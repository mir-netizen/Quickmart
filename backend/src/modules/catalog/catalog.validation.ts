import { z } from 'zod';

const rupees = z.number().positive().max(1_000_000)
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'At most 2 decimal places');
const imageUrl = z.string().trim().url().max(500).refine((u) => u.startsWith('https://'), 'Image URL must use https')
  .optional().or(z.literal('').transform(() => undefined));

export const createProductSchema = z.object({
  name: z.string().trim().min(2).max(200),
  brand: z.string().trim().max(100).optional(),
  categoryId: z.string().min(1).max(36),
  description: z.string().trim().max(5000).optional(),
  unit: z.string().trim().min(1).max(50),
  mrp: rupees,
  image: imageUrl,
});

export const updateProductSchema = createProductSchema.partial().extend({ active: z.boolean().optional() }).strict();

export const createCategorySchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional(),
});
