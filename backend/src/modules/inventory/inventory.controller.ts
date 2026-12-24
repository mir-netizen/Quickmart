import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/database.js';
import { AppError } from '../../shared/errors/index.js';
import { paiseToRupees } from '../../shared/constants/index.js';
import { assertShopAccess, isAdmin } from '../../auth/policies.js';
import { emitToShop } from '../../infrastructure/websocket/index.js';
import { lockInventory, recordAdjustment, refreshListingAvailability } from './inventory.service.js';
import { INVENTORY_REASONS } from './inventory.validation.js';
import { toFrontendProduct } from '../../shared/formatters/product.js';

export class InventoryController {
  /** Full stock view for a shop the caller owns (admins: any shop). */
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const shopId = typeof req.query.shopId === 'string' ? req.query.shopId : '';
      if (!shopId) throw new AppError('VALIDATION_ERROR', 'shopId query parameter is required');
      assertShopAccess(req.user!, shopId);

      const listings = await prisma.shopListing.findMany({ where: { shopId }, include: { product: true, inventory: true } });
      res.json({
        success: true,
        data: listings.map((l) => {
          const physical = l.inventory?.physicalStock ?? 0;
          const reserved = l.inventory?.reservedStock ?? 0;
          const available = Math.max(0, physical - reserved);
          return {
            listing: {
              id: l.id, shopId: l.shopId, productId: l.productId,
              price: paiseToRupees(l.pricePaise), stock: physical, reserved,
              status: l.status, lowStockThreshold: l.lowStockThreshold,
            },
            product: toFrontendProduct(l.product),
            available,
            isLow: available <= l.lowStockThreshold,
          };
        }),
      });
    } catch (error) { next(error); }
  }

  /**
   * Set the physical stock of a listing. The row is locked for the whole read-check-write, so a checkout
   * reserving stock at the same moment can't be lost or pushed below its reservation.
   */
  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const listingId = req.params.listingId as string;
      const { quantity, reason, note } = req.body as { quantity: number; reason: keyof typeof INVENTORY_REASONS; note?: string };

      const listing = await prisma.shopListing.findUnique({ where: { id: listingId }, select: { shopId: true } });
      // Other shops' listings look exactly like missing ones.
      if (!listing || (!isAdmin(req.user) && !req.user!.shopIds.includes(listing.shopId))) {
        throw new AppError('RESOURCE_NOT_FOUND', 'Listing not found');
      }

      const result = await prisma.$transaction(async (tx) => {
        const inv = await lockInventory(tx, listingId);
        if (!inv) throw new AppError('INTERNAL_SERVER_ERROR', 'Inventory record missing');
        if (quantity < inv.reservedStock) {
          throw new AppError('VALIDATION_ERROR', `Stock can't go below the ${inv.reservedStock} unit(s) reserved for open orders`, { reserved: inv.reservedStock });
        }
        if (quantity === inv.physicalStock) return { physical: quantity, reserved: inv.reservedStock };

        await tx.inventory.update({ where: { listingId }, data: { physicalStock: quantity } });
        await recordAdjustment(tx, {
          listingId, adjustmentType: INVENTORY_REASONS[reason],
          quantityChange: quantity - inv.physicalStock, previousQty: inv.physicalStock, resultingQty: quantity,
          reason: note || reason.replace(/_/g, ' '), actorId: req.user!.id,
        });
        await refreshListingAvailability(tx, listingId); // keeps a merchant-disabled listing disabled
        return { physical: quantity, reserved: inv.reservedStock };
      });

      try {
        emitToShop(listing.shopId, 'INVENTORY_UPDATED', { listingId, stock: result.physical, reserved: result.reserved });
      } catch { /* best-effort */ }
      res.json({ success: true, data: true });
    } catch (error) { next(error); }
  }
}

export const inventoryController = new InventoryController();
