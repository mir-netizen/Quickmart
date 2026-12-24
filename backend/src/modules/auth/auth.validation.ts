import { z } from 'zod';
import { normalizePhone, isValidPhone } from '../../shared/utils/index.js';

/** Indian mobile number in any common format; normalised to E.164 (+91XXXXXXXXXX). */
export const phoneSchema = z
  .string()
  .trim()
  .max(20)
  .transform(normalizePhone)
  .refine(isValidPhone, 'Enter a valid 10-digit Indian mobile number');

/** Matches Amazon Cognito's default policy (min 8) plus letter + digit. */
export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');

const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .email('Invalid email address')
  .max(255)
  .optional()
  .or(z.literal('').transform(() => undefined));

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  phone: phoneSchema,
  email: optionalEmail,
  password: passwordSchema,
  /** 'merchant' creates a shop-owner account (no shop yet; set up after sign-in). */
  accountType: z.enum(['customer', 'merchant']).default('customer'),
});

/** `identifier` is a phone number or an email address. */
export const loginSchema = z.object({
  identifier: z.string().trim().min(3, 'Enter your phone number or email').max(255),
  password: z.string().min(1, 'Password is required').max(128),
});

export const otpRequestSchema = z.object({ phone: phoneSchema });

export const otpVerifySchema = z.object({
  phone: phoneSchema,
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code'),
});

export const resetPasswordSchema = z.object({
  phone: phoneSchema,
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code'),
  newPassword: passwordSchema,
});

export const refreshSchema = z.object({ refreshToken: z.string().min(20).max(512) });
export const logoutSchema = z.object({ refreshToken: z.string().min(20).max(512).optional() });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type OtpVerifyInput = z.infer<typeof otpVerifySchema>;
