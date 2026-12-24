import { z } from 'zod';

const name = z.string().trim().min(2, 'Name must be at least 2 characters').max(120);

/** Self-service profile edit. Phone/email changes need re-verification and are deliberately not accepted here. */
export const updateProfileSchema = z.object({ name }).partial().strict();

/** Admin edit of any user. */
export const adminUpdateUserSchema = z
  .object({ name, status: z.enum(['active', 'suspended']) })
  .partial()
  .strict();
