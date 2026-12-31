import * as argon2 from 'argon2';
import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { env, features } from '../../config/env.js';
import { AppError } from '../../shared/errors/index.js';
import { normalizeEmail, normalizePhone, avatarInitials, parseTtlToSeconds, maskPhone } from '../../shared/utils/index.js';
import { signLocalAccessToken } from '../../auth/local-jwt.js';
import { issueOtp, consumeOtp } from '../../auth/otp.js';
import { toFrontendUser, USER_INCLUDE } from '../../shared/formatters/user.js';
import { disconnectUser } from '../../infrastructure/websocket/index.js';
import type { RegisterInput, LoginInput, OtpVerifyInput } from './auth.validation.js';

/**
 * Local identity provider (temporary).
 *
 * Mirrors the Amazon Cognito flows so the swap is mechanical:
 *   register      → SignUp                      (account created UNCONFIRMED, code sent)
 *   verifyOtp     → ConfirmSignUp / custom-auth (phone confirmed, session issued)
 *   login         → InitiateAuth USER_PASSWORD_AUTH
 *   requestOtp    → InitiateAuth CUSTOM_AUTH    (passwordless login code)
 *   refreshTokens → InitiateAuth REFRESH_TOKEN_AUTH
 * When Cognito is adopted this file, local-jwt.ts, otp.ts and the `sessions`/`otp_challenges` tables go away;
 * the Principal layer, policies and every business module stay untouched.
 */

export interface SessionMeta {
  userAgent?: string;
  ipAddress?: string;
}

const PASSWORD_HASH_OPTIONS = { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 } as const;

// Verifying against a throwaway hash when the account doesn't exist keeps response time uniform,
// so attackers can't tell registered identifiers from unregistered ones by timing.
let dummyHash: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  dummyHash ??= argon2.hash(crypto.randomBytes(16).toString('hex'), PASSWORD_HASH_OPTIONS);
  return dummyHash;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export class AuthService {
  /** Create an UNCONFIRMED customer or merchant account and send a verification code. No session is issued yet. */
  async register(input: RegisterInput, meta: SessionMeta) {
    const email = input.email ? normalizeEmail(input.email) : null;
    const phone = input.phone;
    const passwordHash = await argon2.hash(input.password, PASSWORD_HASH_OPTIONS);
    const role = input.accountType === 'merchant' ? 'MERCHANT' : 'CUSTOMER';

    const existing = await prisma.user.findFirst({ where: { OR: [{ phone }, ...(email ? [{ email }] : [])] } });

    if (existing) {
      // An abandoned, never-confirmed sign-up must not lock the real owner of the number out:
      // let the next attempt take it over (the code still goes to the phone's real owner).
      // (Not in the pilot: without a code, taking over would hand the account to whoever asked.)
      const abandoned = features.phoneVerification && existing.phone === phone && !existing.phoneVerified && !existing.deletedAt;
      if (!abandoned) {
        throw new AppError(
          'RESOURCE_CONFLICT',
          existing.phone === phone
            ? 'An account with this phone number already exists'
            : 'An account with this email already exists',
        );
      }
      try {
        // The new attempt decides the account type of the never-confirmed account.
        await prisma.$transaction(async (tx) => {
          await tx.user.update({
            where: { id: existing.id },
            data: { name: input.name, email, passwordHash, avatarInitials: avatarInitials(input.name) },
          });
          await tx.userRole.deleteMany({ where: { userId: existing.id } });
          await tx.userRole.create({ data: { userId: existing.id, role } });
          if (role === 'MERCHANT') await tx.merchantProfile.upsert({ where: { userId: existing.id }, create: { userId: existing.id }, update: {} });
          else await tx.customerProfile.upsert({ where: { userId: existing.id }, create: { userId: existing.id }, update: {} });
        });
      } catch (error) {
        throw this.mapUniqueViolation(error);
      }
    } else {
      try {
        await prisma.user.create({
          data: {
            name: input.name,
            email,
            phone,
            passwordHash,
            status: 'active',
            phoneVerified: !features.phoneVerification,
            avatarInitials: avatarInitials(input.name),
            roles: { create: { role } },
            ...(role === 'MERCHANT' ? { merchantProfile: { create: {} } } : { customerProfile: { create: {} } }),
          },
        });
      } catch (error) {
        throw this.mapUniqueViolation(error);
      }
    }

    if (!features.phoneVerification) {
      // Pilot: no SMS provider, so the account is usable straight away and the user is signed in.
      const user = await prisma.user.findFirstOrThrow({ where: { phone, deletedAt: null }, include: USER_INCLUDE });
      if (!user.phoneVerified) await prisma.user.update({ where: { id: user.id }, data: { phoneVerified: true } });
      return {
        phone,
        verificationRequired: false as const,
        user: toFrontendUser({ ...user, phoneVerified: true } as typeof user),
        ...(await this.createSession(user.id, meta)),
      };
    }

    await issueOtp(phone);
    return { phone, verificationRequired: true as const };
  }

  /** Phone/email + password. Unconfirmed phones must verify first. */
  async login(input: LoginInput, meta: SessionMeta) {
    const identifier = input.identifier.trim();
    const where = identifier.includes('@')
      ? { email: normalizeEmail(identifier) }
      : { phone: normalizePhone(identifier) };

    const user = await prisma.user.findFirst({ where: { ...where, deletedAt: null }, include: USER_INCLUDE });

    // Always spend the same hashing time, whether or not the account exists.
    const validPassword = await argon2.verify(user?.passwordHash ?? (await getDummyHash()), input.password).catch(() => false);
    if (!user || !user.passwordHash || !validPassword) {
      throw new AppError('UNAUTHENTICATED', 'Invalid credentials');
    }
    if (user.status !== 'active') throw new AppError('ACCOUNT_SUSPENDED', 'This account is suspended');

    if (!user.phoneVerified && features.phoneVerification) {
      // Only reached with the correct password, so this reveals nothing to a guesser.
      await issueOtp(user.phone);
      throw new AppError('PHONE_NOT_VERIFIED', 'Verify your phone number to continue', { phone: user.phone, maskedPhone: maskPhone(user.phone) });
    }

    return { user: toFrontendUser(user), ...(await this.createSession(user.id, meta)) };
  }

  /** Passwordless login / sign-up confirmation: send a code if (and only if) the account exists. Always looks successful. */
  async requestOtp(phone: string): Promise<void> {
    const user = await prisma.user.findFirst({ where: { phone, deletedAt: null, status: 'active' }, select: { id: true } });
    if (user) await issueOtp(phone);
  }

  /** Verify a code; confirms the phone number and signs the user in. */
  async verifyOtp(input: OtpVerifyInput, meta: SessionMeta) {
    const ok = await consumeOtp(input.phone, input.code);
    const user = ok
      ? await prisma.user.findFirst({ where: { phone: input.phone, deletedAt: null }, include: USER_INCLUDE })
      : null;
    if (!user) throw new AppError('UNAUTHENTICATED', 'Invalid or expired code');
    if (user.status !== 'active') throw new AppError('ACCOUNT_SUSPENDED', 'This account is suspended');

    if (!user.phoneVerified) {
      await prisma.user.update({ where: { id: user.id }, data: { phoneVerified: true } });
    }
    return { user: toFrontendUser({ ...user, phoneVerified: true } as typeof user), ...(await this.createSession(user.id, meta)) };
  }

  /**
   * Reset a forgotten password with a code sent to the phone (same code mechanism as OTP login).
   * Signs out every device, then signs this one in with the new password.
   */
  async resetPassword(input: { phone: string; code: string; newPassword: string }, meta: SessionMeta) {
    const ok = await consumeOtp(input.phone, input.code);
    const user = ok ? await prisma.user.findFirst({ where: { phone: input.phone, deletedAt: null }, include: USER_INCLUDE }) : null;
    if (!user) throw new AppError('UNAUTHENTICATED', 'Invalid or expired code');
    if (user.status !== 'active') throw new AppError('ACCOUNT_SUSPENDED', 'This account is suspended');

    const passwordHash = await argon2.hash(input.newPassword, PASSWORD_HASH_OPTIONS);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash, phoneVerified: true } });
      await tx.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.auditLog.create({ data: { actorId: user.id, action: 'PASSWORD_RESET', targetType: 'user', targetId: user.id, ipAddress: meta.ipAddress?.slice(0, 45) } });
    });
    disconnectUser(user.id);
    return { user: toFrontendUser(user), ...(await this.createSession(user.id, meta)) };
  }

  async logout(userId: string, refreshToken?: string) {
    await prisma.session.updateMany({
      where: { userId, revokedAt: null, ...(refreshToken ? { tokenHash: hashToken(refreshToken) } : {}) },
      data: { revokedAt: new Date() },
    });
  }

  async getCurrentUser(userId: string) {
    const user = await prisma.user.findFirst({ where: { id: userId, deletedAt: null }, include: USER_INCLUDE });
    if (!user) throw new AppError('UNAUTHENTICATED', 'User not found');
    return toFrontendUser(user);
  }

  /** Rotating refresh tokens. A token works exactly once; suspended or deleted users cannot refresh. */
  async refreshTokens(refreshToken: string, meta: SessionMeta) {
    const session = await prisma.session.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      include: { user: { select: { id: true, status: true, deletedAt: true } } },
    });

    if (!session || session.revokedAt || session.expiresAt < new Date() || session.user.deletedAt || session.user.status !== 'active') {
      throw new AppError('UNAUTHENTICATED', 'Invalid or expired refresh token');
    }

    // Atomic claim: if two requests race with the same token, exactly one wins.
    const claimed = await prisma.session.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (claimed.count !== 1) throw new AppError('UNAUTHENTICATED', 'Invalid or expired refresh token');

    return this.createSession(session.userId, meta);
  }

  // ─── Private helpers ──────────────────────────────────────────────

  private async createSession(userId: string, meta: SessionMeta) {
    const accessToken = signLocalAccessToken(userId);
    const refreshToken = crypto.randomBytes(48).toString('hex');
    await prisma.session.create({
      data: {
        userId,
        tokenHash: hashToken(refreshToken),
        userAgent: meta.userAgent?.slice(0, 500),
        ipAddress: meta.ipAddress?.slice(0, 45),
        expiresAt: new Date(Date.now() + parseTtlToSeconds(env.JWT_REFRESH_TTL) * 1000),
      },
    });
    return { accessToken, refreshToken };
  }

  private mapUniqueViolation(error: unknown): unknown {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return new AppError('RESOURCE_CONFLICT', 'An account with these details already exists');
    }
    return error;
  }
}

export const authService = new AuthService();
