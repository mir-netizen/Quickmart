import { z } from 'zod';

import { shopPhone, pincode, hhmm } from './shop-fields.js';

/** Fields a merchant (or admin) may edit. Approval state, rating, slug and ownership are NOT editable here. */
export const updateShopSchema = z
  .object({
    name: z.string().trim().min(2).max(200),
    description: z.string().trim().max(2000).nullable(),
    phone: shopPhone,
    address: z.string().trim().min(5, 'Enter the full street address').max(500),
    city: z.string().trim().min(2, 'Enter the city').max(100),
    pincode,
    deliveryRadiusKm: z.number().min(1).max(25),
    hours: z.object({ open: hhmm, close: hhmm }),
    isOpen: z.boolean(),
  })
  .partial()
  .strict();

export const shopIdParamSchema = z.object({ id: z.string().min(1).max(36) });

export type UpdateShopInput = z.infer<typeof updateShopSchema>;
