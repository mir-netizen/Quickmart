import { z } from 'zod';
import { env } from '../../config/env.js';

export const addItemSchema = z.object({
  listingId: z.string().min(1).max(36),
  quantity: z.number().int().min(1).max(env.MAX_CART_ITEM_QUANTITY).default(1),
});

export const setQuantitySchema = z.object({
  quantity: z.number().int().min(0).max(env.MAX_CART_ITEM_QUANTITY),
});

export const couponSchema = z.object({
  code: z.string().trim().min(2).max(50),
});
