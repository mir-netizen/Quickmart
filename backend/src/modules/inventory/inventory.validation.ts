import { z } from 'zod';

/** UI reasons → ledger adjustment types. */
export const INVENTORY_REASONS = {
  physical_stock_update: 'MANUAL_CORRECTION',
  correction: 'MANUAL_CORRECTION',
  received_supply: 'STOCK_RECEIVED',
  damage: 'DAMAGE',
  expiry: 'EXPIRED',
  return: 'RETURN',
} as const;

export const updateStockSchema = z.object({
  /** The new PHYSICAL count on the shelf. */
  quantity: z.number().int().min(0).max(1_000_000),
  reason: z.enum(Object.keys(INVENTORY_REASONS) as [keyof typeof INVENTORY_REASONS, ...(keyof typeof INVENTORY_REASONS)[]]),
  note: z.string().trim().max(300).optional(),
});
