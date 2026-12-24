import { z } from 'zod';

/** Rupees with at most two decimals, strictly positive. */
const rupees = z
  .number()
  .positive('Price must be greater than 0')
  .max(1_000_000)
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'Price can have at most 2 decimal places');

export const addListingSchema = z.object({
  productId: z.string().min(1).max(36),
  price: rupees,
  stock: z.number().int().min(0).max(1_000_000).default(0),
});

/** Merchants may only toggle active/disabled; out_of_stock is derived from inventory by the system. */
export const updateListingSchema = z
  .object({
    price: rupees,
    status: z.enum(['active', 'disabled']),
  })
  .partial()
  .strict()
  .refine((v) => v.price !== undefined || v.status !== undefined, 'Nothing to update');
