import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { AppError } from '../../shared/errors/index.js';
import { paiseToRupees } from '../../shared/constants/index.js';

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

export function normalizeCouponCode(code: string): string {
  return code.trim().toUpperCase();
}

/**
 * Validate a coupon for a customer and a subtotal. Throws a user-readable error when it can't be used.
 * Rules: exists + active, not expired, minimum subtotal met, customer hasn't used it, global limit not reached.
 * The discount can never exceed the subtotal (delivery fee is not discountable).
 */
export async function validateCoupon(db: Db, rawCode: string, userId: string, subtotalPaise: number) {
  const code = normalizeCouponCode(rawCode);
  const coupon = await db.coupon.findFirst({ where: { code, active: true } });
  if (!coupon || (coupon.expiresAt && coupon.expiresAt <= new Date())) {
    throw new AppError('VALIDATION_ERROR', 'This coupon is invalid or has expired');
  }
  if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) {
    throw new AppError('VALIDATION_ERROR', 'This coupon has been fully redeemed');
  }
  if (subtotalPaise < coupon.minSubtotalPaise) {
    throw new AppError('VALIDATION_ERROR', `Add items worth ₹${paiseToRupees(coupon.minSubtotalPaise - subtotalPaise)} more to use this coupon`);
  }
  const used = await db.couponRedemption.findUnique({ where: { couponId_userId: { couponId: coupon.id, userId } } });
  if (used) throw new AppError('VALIDATION_ERROR', 'You have already used this coupon');

  return { coupon, discountPaise: Math.min(coupon.amountPaise, subtotalPaise) };
}

/** Claim a coupon for an order, inside the order transaction. Safe under concurrency. */
export async function redeemCoupon(tx: Tx, couponId: string, usageLimit: number | null, userId: string, orderId: string): Promise<void> {
  const claimed = await tx.coupon.updateMany({
    where: { id: couponId, ...(usageLimit !== null ? { usedCount: { lt: usageLimit } } : {}) },
    data: { usedCount: { increment: 1 } },
  });
  if (claimed.count !== 1) throw new AppError('VALIDATION_ERROR', 'This coupon has been fully redeemed');
  try {
    await tx.couponRedemption.create({ data: { couponId, userId, orderId } });
  } catch {
    throw new AppError('VALIDATION_ERROR', 'You have already used this coupon');
  }
}

/** Order cancelled/rejected: the coupon becomes usable again. */
export async function releaseCoupon(tx: Tx, orderId: string): Promise<void> {
  const redemption = await tx.couponRedemption.findUnique({ where: { orderId } });
  if (!redemption) return;
  await tx.couponRedemption.delete({ where: { id: redemption.id } });
  await tx.coupon.updateMany({ where: { id: redemption.couponId, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } });
}
