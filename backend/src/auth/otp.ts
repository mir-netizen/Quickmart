import crypto from 'crypto';
import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { maskPhone } from '../shared/utils/index.js';

/** Delivery channel for one-time codes. Replace ConsoleOtpSender with an SMS provider (or Cognito) later. */
export interface OtpSender {
  send(phone: string, code: string): Promise<void>;
}

class ConsoleOtpSender implements OtpSender {
  async send(phone: string, code: string): Promise<void> {
    // Development only (env.ts refuses OTP_PROVIDER=console in production).
    console.log(`📱 [DEV OTP] code for ${phone}: ${code}`);
  }
}

const sender: OtpSender = new ConsoleOtpSender();

function hashCode(phone: string, code: string): string {
  // Bound to the phone number and keyed with the server secret, so a leaked table can't be reversed cheaply.
  return crypto.createHmac('sha256', env.JWT_SECRET).update(`otp:${phone}:${code}`).digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

/**
 * Create and deliver a code. Returns false when suppressed by the resend cooldown or the hourly cap.
 * Callers must NOT reveal that difference to clients (it would let attackers probe which phones are registered).
 */
export async function issueOtp(phone: string): Promise<boolean> {
  const now = Date.now();

  const latest = await prisma.otpChallenge.findFirst({ where: { phone }, orderBy: { createdAt: 'desc' } });
  if (latest && now - latest.createdAt.getTime() < env.OTP_RESEND_COOLDOWN_SECONDS * 1000) return false;

  const lastHour = await prisma.otpChallenge.count({ where: { phone, createdAt: { gt: new Date(now - 3_600_000) } } });
  if (lastHour >= env.OTP_MAX_PER_HOUR) return false;

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await prisma.otpChallenge.create({
    data: { phone, codeHash: hashCode(phone, code), expiresAt: new Date(now + env.OTP_TTL_SECONDS * 1000) },
  });
  await sender.send(phone, code);
  return true;
}

/**
 * Check a submitted code. Single use, expiry-bound, and attempt-limited per challenge.
 * Returns true exactly once for a correct code.
 */
export async function consumeOtp(phone: string, code: string): Promise<boolean> {
  const challenge = await prisma.otpChallenge.findFirst({
    where: { phone, consumedAt: null, expiresAt: { gt: new Date() }, attempts: { lt: env.OTP_MAX_ATTEMPTS } },
    orderBy: { createdAt: 'desc' },
  });
  if (!challenge) return false;

  // Count the attempt atomically BEFORE comparing, so parallel guesses can't exceed the limit.
  const counted = await prisma.otpChallenge.updateMany({
    where: { id: challenge.id, consumedAt: null, attempts: { lt: env.OTP_MAX_ATTEMPTS } },
    data: { attempts: { increment: 1 } },
  });
  if (counted.count !== 1) return false;

  if (!safeEqual(challenge.codeHash, hashCode(phone, code))) return false;

  // Single use: only one concurrent request can flip consumedAt.
  const used = await prisma.otpChallenge.updateMany({
    where: { id: challenge.id, consumedAt: null },
    data: { consumedAt: new Date() },
  });
  if (used.count !== 1) return false;

  // Any other outstanding codes for this phone are void now.
  await prisma.otpChallenge.updateMany({ where: { phone, consumedAt: null }, data: { consumedAt: new Date() } });
  return true;
}

export { maskPhone };
