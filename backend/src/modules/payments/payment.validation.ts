import { z } from 'zod';
import { UTR_PATTERN } from './payment.service.js';

export const submitPaymentSchema = z.object({
  utr: z.string().trim().regex(UTR_PATTERN, 'Enter the 12-digit UPI reference number from your payment app'),
});

export const confirmPaymentSchema = z.object({
  note: z.string().trim().min(3).max(500).optional(),
});

export const rejectPaymentSchema = z.object({
  reason: z.string().trim().min(3, 'Say why the payment was not accepted').max(500),
});

/** Admin decision on a refund. Accepts either casing. */
export const decideRefundSchema = z.object({
  decision: z.string().trim().toUpperCase().pipe(z.enum(['APPROVED', 'REJECTED'])),
  note: z.string().trim().max(500).optional(),
});

export const processRefundSchema = z.object({
  refundRef: z.string().trim().regex(/^[A-Za-z0-9-]{6,50}$/, 'Enter the reference of the money sent back (6-50 letters/digits)'),
});

export const createRefundSchema = z.object({
  orderId: z.string().min(1).max(36),
  amount: z.number().positive().max(1_000_000).refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'At most 2 decimal places'),
  reason: z.string().trim().min(3).max(500),
});
