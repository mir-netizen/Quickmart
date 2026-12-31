import * as argon2 from 'argon2';
import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { AppError } from '../../shared/errors/index.js';
import { normalizeEmail } from '../../shared/utils/index.js';
import { issueOtp, consumeOtp } from '../../auth/otp.js';
import { disconnectUser } from '../../infrastructure/websocket/index.js';
import { toFrontendUser, USER_INCLUDE } from '../../shared/formatters/user.js';
import type { Principal } from '../../auth/principal.js';
import { notifyAdmins, pushNotification } from '../notifications/notification.service.js';

export const PASSWORD_HASH_OPTIONS = { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 } as const;

const hashToken = (t: string) => crypto.createHash('sha256').update(t).digest('hex');
const OPEN_ORDER_STATUSES = ['PLACED', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'PICKED_UP', 'OUT_FOR_DELIVERY'];

/**
 * Self-service account changes. Every sensitive change re-checks the current password, is written to the audit
 * log, and (for passwords) signs out the user's other devices. Phone changes are proven with a one-time code sent
 * to the NEW number (printed in the server log during development; real SMS once an SMS provider is configured).
 * When Amazon Cognito is adopted these map to ChangePassword / UpdateUserAttributes / VerifyUserAttribute / DeleteUser.
 */
export class AccountService {
  private async loadWithPassword(userId: string, password: string) {
    const user = await prisma.user.findFirst({ where: { id: userId, deletedAt: null } });
    if (!user) throw new AppError('UNAUTHENTICATED', 'Account not found');
    if (!user.passwordHash) throw new AppError('VALIDATION_ERROR', 'Your account has no password yet. Use "Forgot password" to set one.');
    const ok = await argon2.verify(user.passwordHash, password).catch(() => false);
    if (!ok) throw new AppError('VALIDATION_ERROR', 'Your current password is incorrect', { currentPassword: ['Incorrect password'] });
    return user;
  }

  private audit(tx: Prisma.TransactionClient | typeof prisma, userId: string, action: string, metadata?: Prisma.InputJsonValue) {
    return tx.auditLog.create({ data: { actorId: userId, action, targetType: 'user', targetId: userId, metadata } });
  }

  /** Change password; every other signed-in device is signed out (the current one stays if its refresh token is given). */
  async changePassword(principal: Principal, currentPassword: string, newPassword: string, keepRefreshToken?: string) {
    await this.loadWithPassword(principal.id, currentPassword);
    if (currentPassword === newPassword) throw new AppError('VALIDATION_ERROR', 'Choose a password different from the current one', { newPassword: ['Must be different'] });
    const passwordHash = await argon2.hash(newPassword, PASSWORD_HASH_OPTIONS);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: principal.id }, data: { passwordHash } });
      await tx.session.updateMany({
        where: { userId: principal.id, revokedAt: null, ...(keepRefreshToken ? { NOT: { tokenHash: hashToken(keepRefreshToken) } } : {}) },
        data: { revokedAt: new Date() },
      });
      await this.audit(tx, principal.id, 'PASSWORD_CHANGED');
    });
    return { changed: true };
  }

  /** Set, change or remove the email (it is optional). Not verified until an email service exists. */
  async changeEmail(principal: Principal, currentPassword: string, email: string | null) {
    await this.loadWithPassword(principal.id, currentPassword);
    const next = email ? normalizeEmail(email) : null;
    try {
      const user = await prisma.user.update({ where: { id: principal.id }, data: { email: next, emailVerified: false }, include: USER_INCLUDE });
      await this.audit(prisma, principal.id, 'EMAIL_CHANGED');
      return toFrontendUser(user);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError('RESOURCE_CONFLICT', 'This email is already used by another account', { email: ['Already in use'] });
      }
      throw error;
    }
  }

  /** Step 1 of a phone change: check the password and that the number is free, then send a code to the new number. */
  async requestPhoneChange(principal: Principal, currentPassword: string, newPhone: string) {
    const user = await this.loadWithPassword(principal.id, currentPassword);
    if (user.phone === newPhone) throw new AppError('VALIDATION_ERROR', 'This is already your number', { newPhone: ['Same as current'] });
    const taken = await prisma.user.findFirst({ where: { phone: newPhone }, select: { id: true } });
    if (taken) throw new AppError('RESOURCE_CONFLICT', 'This number is already used by another account', { newPhone: ['Already in use'] });
    if (!(await issueOtp(newPhone))) throw new AppError('RATE_LIMITED', 'Please wait a minute before requesting another code');
    return { sent: true, phone: newPhone };
  }

  /** Step 2: the code proves the user holds the new number. */
  async confirmPhoneChange(principal: Principal, newPhone: string, code: string) {
    if (!(await consumeOtp(newPhone, code))) throw new AppError('VALIDATION_ERROR', 'Invalid or expired code', { code: ['Invalid or expired code'] });
    try {
      const user = await prisma.$transaction(async (tx) => {
        const u = await tx.user.update({ where: { id: principal.id }, data: { phone: newPhone, phoneVerified: true }, include: USER_INCLUDE });
        await this.audit(tx, principal.id, 'PHONE_CHANGED', { phone: `${newPhone.slice(0, 3)}****${newPhone.slice(-4)}` });
        return u;
      });
      return toFrontendUser(user);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError('RESOURCE_CONFLICT', 'This number was just taken by another account');
      }
      throw error;
    }
  }

  /**
   * Customer deletes their own account. Personal details are erased (name, phone, email, password, addresses);
   * past orders stay for the shops' and platform's records, linked to an anonymous "Deleted user".
   * Not allowed while an order is still in progress. Shop owners and admins can't self-delete.
   */
  async deleteAccount(principal: Principal, password: string) {
    if (principal.roles.includes('ADMIN')) throw new AppError('FORBIDDEN', 'Administrator accounts cannot be deleted here');
    if (principal.shopIds.length) throw new AppError('FORBIDDEN', 'Accounts that own a shop must be closed by the platform. Please contact support.');
    await this.loadWithPassword(principal.id, password);

    const open = await prisma.order.count({ where: { customerId: principal.id, status: { in: OPEN_ORDER_STATUSES } } });
    if (open) throw new AppError('RESOURCE_CONFLICT', `You have ${open} order(s) still in progress. Wait for them to finish or cancel them first.`);

    await prisma.$transaction(async (tx) => {
      await anonymizeUser(tx, principal.id, 'Deleted user');
      await this.audit(tx, principal.id, 'ACCOUNT_DELETED');
    });
    disconnectUser(principal.id);
    return { deleted: true };
  }

  // ─── Shop owners: closing the account goes through the platform ─────────────

  /** A shop owner asks the platform to close their account. One open request at a time. */
  async requestClosure(principal: Principal, message: string) {
    if (!principal.roles.includes('MERCHANT')) throw new AppError('FORBIDDEN', 'Only shop owners send closure requests; customers can delete their account directly');
    const open = await prisma.accountRequest.findFirst({ where: { userId: principal.id, type: 'CLOSE_ACCOUNT', status: 'OPEN' } });
    if (open) throw new AppError('RESOURCE_CONFLICT', 'You already have a closure request waiting for the platform');
    const user = await prisma.user.findUniqueOrThrow({ where: { id: principal.id }, select: { name: true } });

    const { request, notes } = await prisma.$transaction(async (tx) => {
      const request = await tx.accountRequest.create({ data: { userId: principal.id, type: 'CLOSE_ACCOUNT', message } });
      await this.audit(tx, principal.id, 'ACCOUNT_CLOSURE_REQUESTED');
      const notes = await notifyAdmins(tx, {
        type: 'ACCOUNT_CLOSURE_REQUESTED', title: 'Account closure request',
        message: `${user.name} asked to close their shop account: ${message.slice(0, 200)}`,
        relatedEntity: 'shop', relatedEntityId: principal.shopId ?? undefined,
      });
      return { request, notes };
    });
    notes.forEach(pushNotification);
    return formatRequest(request);
  }

  async myRequests(principal: Principal) {
    const rows = await prisma.accountRequest.findMany({ where: { userId: principal.id }, orderBy: { createdAt: 'desc' }, take: 20 });
    return rows.map(formatRequest);
  }

  async withdrawRequest(principal: Principal, requestId: string) {
    const moved = await prisma.accountRequest.updateMany({ where: { id: requestId, userId: principal.id, status: 'OPEN' }, data: { status: 'WITHDRAWN', resolvedAt: new Date() } });
    if (moved.count !== 1) throw new AppError('RESOURCE_NOT_FOUND', 'No open request to withdraw');
    return this.myRequests(principal);
  }
}

function formatRequest(r: { id: string; type: string; message: string; status: string; resolutionNote: string | null; createdAt: Date; resolvedAt: Date | null }) {
  return {
    id: r.id, type: r.type, message: r.message, status: r.status.toLowerCase(), resolutionNote: r.resolutionNote || '',
    createdAt: r.createdAt.toISOString(), resolvedAt: r.resolvedAt?.toISOString() ?? null,
  };
}

/**
 * Erase a user's personal data in place (the row stays so orders, shops and audit history remain consistent):
 * name, email, phone, password, addresses, cart and sessions.
 */
export async function anonymizeUser(tx: Prisma.TransactionClient, userId: string, label: string) {
  await tx.user.update({
    where: { id: userId },
    data: {
      name: label, avatarInitials: label.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase(), email: null,
      phone: `deleted-${userId.slice(0, 8)}`, // frees the real number for future sign-ups (phone is unique)
      passwordHash: null, phoneVerified: false, emailVerified: false,
      status: 'suspended', deletedAt: new Date(),
    },
  });
  await tx.address.deleteMany({ where: { userId } });
  const cart = await tx.cart.findUnique({ where: { customerId: userId } });
  if (cart) await tx.cart.delete({ where: { id: cart.id } });
  await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
}

export { formatRequest };
export const accountService = new AccountService();
