import { Request, Response, NextFunction } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { AppError } from '../../shared/errors/index.js';
import { paiseToRupees, rupeesToPaise } from '../../shared/constants/index.js';
import { assertShopAccess, canSeeShopInternals, isAdmin, shopVisibilityScope } from '../../auth/policies.js';
import type { Principal } from '../../auth/principal.js';
import { toFrontendProduct } from '../../shared/formatters/product.js';

type ListingRow = {
  id: string; shopId: string; productId: string; pricePaise: number; status: string; lowStockThreshold: number;
  inventory?: { physicalStock: number; reservedStock: number } | null;
};

/**
 * Stock exposure depends on the viewer. The shop's owner and admins see exact physical/reserved counts;
 * everyone else only gets the net sellable quantity (reserved is reported as 0), which keeps the
 * `stock - reserved` calculation in the UI correct without revealing competitors' internal numbers.
 */
function formatListing(l: ListingRow, viewer?: Principal) {
  const physical = l.inventory?.physicalStock ?? 0;
  const reserved = l.inventory?.reservedStock ?? 0;
  const internal = canSeeShopInternals(viewer, l.shopId);
  return {
    id: l.id, shopId: l.shopId, productId: l.productId,
    price: paiseToRupees(l.pricePaise),
    stock: internal ? physical : Math.max(0, physical - reserved),
    reserved: internal ? reserved : 0,
    status: l.status, lowStockThreshold: l.lowStockThreshold,
  };
}


/** Listings are visible when their shop is approved, or the viewer owns the shop / is an admin. */
function listingVisibility(viewer?: Principal) {
  return { shop: shopVisibilityScope(viewer) };
}

export class ListingController {
  /**
   * Customer browsing, one page at a time: products on sale in approved shops, optionally filtered by shop,
   * category and search text. Disabled listings and archived products are never included.
   */
  async browse(req: Request, res: Response, next: NextFunction) {
    try {
      const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 100) : undefined);
      const shopId = str(req.query.shopId);
      const categoryId = str(req.query.categoryId);
      const query = str(req.query.query);
      const limit = Math.min(Math.max(Number(req.query.limit) || 24, 1), 60);
      const page = Math.max(Number(req.query.page) || 1, 1);

      const where: Prisma.ShopListingWhereInput = {
        status: { not: 'disabled' },
        shop: { approvalStatus: 'APPROVED', ...(shopId ? { id: shopId } : {}) },
        product: {
          active: true,
          ...(categoryId ? { categoryId } : {}),
          ...(query ? { OR: [{ name: { contains: query, mode: 'insensitive' } }, { brand: { contains: query, mode: 'insensitive' } }] } : {}),
        },
      };
      const [total, rows] = await Promise.all([
        prisma.shopListing.count({ where }),
        prisma.shopListing.findMany({
          where,
          include: { product: true, inventory: true, shop: { select: { id: true, name: true } } },
          // In-stock first, then alphabetical inside a shop / newest across shops.
          orderBy: shopId ? [{ status: 'asc' }, { product: { name: 'asc' } }] : [{ status: 'asc' }, { updatedAt: 'desc' }],
          skip: (page - 1) * limit,
          take: limit,
        }),
      ]);
      res.json({
        success: true,
        data: {
          items: rows.map((l) => ({ listing: formatListing(l, req.user), product: toFrontendProduct(l.product), shop: l.shop })),
          total, page, limit, hasMore: page * limit < total,
        },
      });
    } catch (error) { next(error); }
  }

  /** Listings for a shop (hydrated with product data) */
  async shopListings(req: Request, res: Response, next: NextFunction) {
    try {
      const shopId = req.params.shopId as string;
      const { categoryId, query, status } = req.query;
      const where: Record<string, unknown> = { shopId, ...listingVisibility(req.user) };
      if (typeof status === 'string' && status) where.status = status;

      const listings = await prisma.shopListing.findMany({ where, include: { product: true, inventory: true } });

      let result = listings.map((l) => ({ listing: formatListing(l, req.user), product: toFrontendProduct(l.product) }));
      if (typeof categoryId === 'string' && categoryId) result = result.filter((r) => r.product.categoryId === categoryId);
      if (typeof query === 'string' && query) {
        const q = query.toLowerCase();
        result = result.filter((r) => `${r.product.name} ${r.product.brand}`.toLowerCase().includes(q));
      }
      res.json({ success: true, data: result });
    } catch (error) { next(error); }
  }

  /** Single listing with product and shop */
  async getListing(req: Request, res: Response, next: NextFunction) {
    try {
      const listing = await prisma.shopListing.findFirst({
        where: { id: req.params.id as string, ...listingVisibility(req.user) },
        include: { product: true, shop: true, inventory: true },
      });
      if (!listing) throw new AppError('RESOURCE_NOT_FOUND', 'Listing not found');
      res.json({
        success: true,
        data: {
          listing: formatListing(listing, req.user),
          product: toFrontendProduct(listing.product),
          shop: { id: listing.shop.id, name: listing.shop.name },
        },
      });
    } catch (error) { next(error); }
  }

  /** Add a catalogue product to a shop the caller owns (admins: any shop). */
  async addToShop(req: Request, res: Response, next: NextFunction) {
    try {
      const shopId = req.params.shopId as string;
      assertShopAccess(req.user!, shopId);
      const { productId, price, stock } = req.body as { productId: string; price: number; stock: number };

      const [shop, product] = await Promise.all([
        prisma.shop.findUnique({ where: { id: shopId }, select: { id: true } }),
        prisma.product.findFirst({ where: { id: productId, active: true } }),
      ]);
      if (!shop) throw new AppError('RESOURCE_NOT_FOUND', 'Shop not found');
      if (!product) throw new AppError('RESOURCE_NOT_FOUND', 'Product not found');

      const pricePaise = rupeesToPaise(price);
      if (pricePaise > product.mrpPaise) throw new AppError('VALIDATION_ERROR', 'Selling price cannot exceed the product MRP');

      const duplicate = await prisma.shopListing.findUnique({ where: { shopId_productId: { shopId, productId } } });
      if (duplicate) throw new AppError('RESOURCE_CONFLICT', 'This product is already in your shop');

      const listing = await prisma.$transaction(async (tx) => {
        const l = await tx.shopListing.create({
          data: { shopId, productId, pricePaise, status: stock > 0 ? 'active' : 'out_of_stock', lowStockThreshold: 5 },
        });
        await tx.inventory.create({ data: { listingId: l.id, physicalStock: stock, reservedStock: 0 } });
        return l;
      });

      const full = await prisma.shopListing.findUnique({ where: { id: listing.id }, include: { inventory: true } });
      res.status(201).json({ success: true, data: formatListing(full!, req.user) });
    } catch (error) { next(error); }
  }

  /** Update a listing's price / enabled state. Only the owning shop (or an admin) may do this. */
  async updateListing(req: Request, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string;
      const { price, status } = req.body as { price?: number; status?: 'active' | 'disabled' };

      const listing = await prisma.shopListing.findUnique({
        where: { id },
        include: { product: true, inventory: true },
      });
      // Unknown ids and other shops' listings look identical to a merchant.
      if (!listing || (!isAdmin(req.user) && !req.user!.shopIds.includes(listing.shopId))) {
        throw new AppError('RESOURCE_NOT_FOUND', 'Listing not found');
      }

      const data: Record<string, unknown> = {};
      const ownProduct = listing.product.shopId === listing.shopId;
      if (price !== undefined) {
        const pricePaise = rupeesToPaise(price);
        // Platform catalogue products have a real MRP the shop can't exceed. A shop's own product has no
        // separate MRP: its reference price simply follows the shop's price.
        if (!ownProduct && pricePaise > listing.product.mrpPaise) throw new AppError('VALIDATION_ERROR', 'Selling price cannot exceed the product MRP');
        data.pricePaise = pricePaise;
      }
      if (status !== undefined) {
        const available = (listing.inventory?.physicalStock ?? 0) - (listing.inventory?.reservedStock ?? 0);
        data.status = status === 'active' && available <= 0 ? 'out_of_stock' : status;
      }

      await prisma.$transaction(async (tx) => {
        await tx.shopListing.update({ where: { id }, data });
        if (ownProduct && data.pricePaise !== undefined) await tx.product.update({ where: { id: listing.productId }, data: { mrpPaise: data.pricePaise as number } });
      });
      res.json({ success: true, data: true });
    } catch (error) { next(error); }
  }

  /** Availability of a product, optionally within one shop */
  async getByProductId(req: Request, res: Response, next: NextFunction) {
    try {
      const productId = req.params.productId as string;
      const shopId = typeof req.query.shopId === 'string' ? req.query.shopId : undefined;
      const product = await prisma.product.findUnique({ where: { id: productId } });
      if (!product) throw new AppError('RESOURCE_NOT_FOUND', 'Product not found');

      const listing = await prisma.shopListing.findFirst({
        where: { productId, status: 'active', ...(shopId ? { shopId } : {}), ...listingVisibility(req.user) },
        include: { product: true, shop: true, inventory: true },
      });
      if (!listing) throw new AppError('RESOURCE_NOT_FOUND', 'This product is not listed in an active shop');

      res.json({
        success: true,
        data: {
          listing: formatListing(listing, req.user),
          product: toFrontendProduct(listing.product),
          shop: { id: listing.shop.id, name: listing.shop.name },
        },
      });
    } catch (error) { next(error); }
  }
}

export const listingController = new ListingController();
