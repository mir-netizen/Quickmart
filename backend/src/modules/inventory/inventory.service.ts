import type { Prisma } from '@prisma/client';
import { AppError } from '../../shared/errors/index.js';

type Tx = Prisma.TransactionClient;

/**
 * ALL stock mutations go through this file. Each one is a single conditional SQL UPDATE, so the check
 * and the change happen atomically inside the database (no read-then-write gap), and the CHECK constraints on the
 * `inventory` table are the final safety net:  0 <= reservedStock <= physicalStock.
 *
 * Callers must run inside a transaction and touch listings in a consistent order (sort by listingId)
 * to rule out deadlocks.
 */

/** Reserve `qty` units for an order. Returns false when fewer than `qty` units are sellable. */
export async function reserveStock(tx: Tx, listingId: string, qty: number): Promise<boolean> {
  const affected = await tx.$executeRaw`
    UPDATE "inventory"
       SET "reservedStock" = "reservedStock" + ${qty}, "updatedAt" = CURRENT_TIMESTAMP(3)
     WHERE "listingId" = ${listingId} AND "physicalStock" - "reservedStock" >= ${qty}`;
  return affected === 1;
}

/** Give reserved units back (order cancelled/rejected). */
export async function releaseStock(tx: Tx, listingId: string, qty: number): Promise<void> {
  const affected = await tx.$executeRaw`
    UPDATE "inventory"
       SET "reservedStock" = "reservedStock" - ${qty}, "updatedAt" = CURRENT_TIMESTAMP(3)
     WHERE "listingId" = ${listingId} AND "reservedStock" >= ${qty}`;
  if (affected !== 1) throw new AppError('INTERNAL_SERVER_ERROR', 'Inventory is inconsistent for a listing; release refused');
}

/** Order delivered: the reserved units physically leave the shop. */
export async function fulfillStock(tx: Tx, listingId: string, qty: number): Promise<void> {
  const affected = await tx.$executeRaw`
    UPDATE "inventory"
       SET "physicalStock" = "physicalStock" - ${qty}, "reservedStock" = "reservedStock" - ${qty}, "updatedAt" = CURRENT_TIMESTAMP(3)
     WHERE "listingId" = ${listingId} AND "reservedStock" >= ${qty} AND "physicalStock" >= ${qty}`;
  if (affected !== 1) throw new AppError('INTERNAL_SERVER_ERROR', 'Inventory is inconsistent for a listing; fulfilment refused');
}

/** Row-lock an inventory record and read its current numbers (use before a read-modify-write). */
export async function lockInventory(tx: Tx, listingId: string): Promise<{ physicalStock: number; reservedStock: number } | null> {
  const rows = await tx.$queryRaw<{ physicalStock: number; reservedStock: number }[]>`
    SELECT "physicalStock", "reservedStock" FROM "inventory" WHERE "listingId" = ${listingId} FOR UPDATE`;
  return rows[0] ?? null;
}

/** Keep `active` / `out_of_stock` in step with sellable stock. A merchant-disabled listing stays disabled. */
export async function refreshListingAvailability(tx: Tx, listingId: string): Promise<void> {
  const [listing, inv] = await Promise.all([
    tx.shopListing.findUnique({ where: { id: listingId }, select: { status: true } }),
    tx.inventory.findUnique({ where: { listingId }, select: { physicalStock: true, reservedStock: true } }),
  ]);
  if (!listing || !inv || listing.status === 'disabled') return;
  const next = inv.physicalStock - inv.reservedStock > 0 ? 'active' : 'out_of_stock';
  if (next !== listing.status) await tx.shopListing.update({ where: { id: listingId }, data: { status: next } });
}

export async function recordAdjustment(
  tx: Tx,
  entry: {
    listingId: string;
    adjustmentType: 'STOCK_RECEIVED' | 'MANUAL_CORRECTION' | 'DAMAGE' | 'EXPIRED' | 'RETURN' | 'ORDER_RESERVATION' | 'ORDER_RELEASE' | 'ORDER_FULFILLMENT';
    quantityChange: number;
    previousQty: number;
    resultingQty: number;
    reason?: string;
    actorId?: string | null;
    orderId?: string;
  },
): Promise<void> {
  await tx.inventoryAdjustment.create({
    data: { ...entry, reason: entry.reason?.slice(0, 500), actorId: entry.actorId ?? null },
  });
}
