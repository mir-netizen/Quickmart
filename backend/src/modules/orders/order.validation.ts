import { z } from 'zod';

/**
 * Payment methods actually supported: direct UPI to the shop, or cash. ('card' had no gateway behind it
 * and is no longer accepted for new orders; old orders keep their stored value.)
 */
export const createOrderSchema = z.object({
  addressId: z.string().min(1).max(36),
  paymentMethod: z.enum(['upi', 'cod']),
  notes: z.string().trim().max(500).optional(),
});

/** Client-generated per-attempt key (e.g. a UUID) sent as the `X-Idempotency-Key` header. */
export const idempotencyKeySchema = z.string().regex(/^[A-Za-z0-9_-]{8,100}$/, 'Invalid X-Idempotency-Key header');

export const advanceOrderSchema = z.object({
  status: z.enum(['accepted', 'preparing', 'ready', 'picked_up', 'out_for_delivery', 'delivered']),
});

export const rejectOrderSchema = z.object({
  reason: z.string().trim().min(3).max(500).optional(),
});

export const cancelOrderSchema = z.object({
  reason: z.string().trim().min(3).max(500).optional(),
});
