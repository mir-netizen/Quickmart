import { z } from 'zod';

export const shopDecisionSchema = z.object({
  reason: z.string().trim().min(3, 'Give a short reason').max(500).optional(),
});

export const shopSuspendSchema = z.object({
  reason: z.string().trim().min(3, 'Give a short reason').max(500),
});

export const documentRejectSchema = z.object({
  reason: z.string().trim().min(3, 'Tell the merchant what is wrong').max(500),
});
