import { z } from 'zod';

/** Shop contact number: accepts "98765 43210", "+91 98765-43210", "09876543210"; stored as 10 digits. */
export const shopPhone = z
  .string()
  .transform((v) => {
    const d = v.replace(/\D/g, '');
    if (d.length === 12 && d.startsWith('91')) return d.slice(2);
    if (d.length === 11 && d.startsWith('0')) return d.slice(1);
    return d;
  })
  .refine((d) => /^\d{10}$/.test(d), 'Enter a 10-digit phone number');

/** Indian pincode; spaces typed by the user ("560 038") are ignored. */
export const pincode = z
  .string()
  .transform((v) => v.replace(/\s/g, ''))
  .refine((v) => /^\d{6}$/.test(v), 'Enter a 6-digit pincode');

export const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 07:00');
