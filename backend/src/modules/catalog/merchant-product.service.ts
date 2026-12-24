import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../../config/database.js';
import { AppError } from '../../shared/errors/index.js';
import { paiseToRupees, rupeesToPaise } from '../../shared/constants/index.js';
import { slugify } from '../../shared/utils/index.js';
import type { Principal } from '../../auth/principal.js';
import { storage, deleteQuietly } from '../../infrastructure/storage/index.js';
import { requireFileType } from '../../middleware/upload.middleware.js';
import { recordAdjustment } from '../inventory/inventory.service.js';
import { toFrontendProduct } from '../../shared/formatters/product.js';

export interface CreateShopProductInput {
  name: string;
  brand: string;
  categoryId: string;
  /** Optional pack size, e.g. { value: 500, unit: 'g' }. */
  size?: { value: number; unit: 'g' | 'kg' | 'ml' | 'L' | 'pcs' };
  quantity: number;
  price: number;
  description?: string;
}

async function uniqueSlug(base: string): Promise<string> {
  const root = slugify(base).slice(0, 170) || 'product';
  for (let i = 0; i < 20; i++) {
    const candidate = i === 0 ? root : `${root}-${i + 1}`;
    if (!(await prisma.product.findUnique({ where: { slug: candidate }, select: { id: true } }))) return candidate;
  }
  return `${root}-${uuidv4().slice(0, 8)}`;
}

/**
 * Products a merchant creates for their own shop. Each one is a catalogue product owned by the shop
 * (products.shopId) plus the shop's listing and opening stock, created together in one transaction.
 */
export class MerchantProductService {
  async create(principal: Principal, shopId: string, input: CreateShopProductInput) {
    const category = await prisma.category.findFirst({ where: { id: input.categoryId, active: true } });
    if (!category) throw new AppError('VALIDATION_ERROR', 'Choose a valid category', { categoryId: ['Choose a category'] });

    const unit = input.size ? `${input.size.value} ${input.size.unit}` : '1 unit';
    const duplicate = await prisma.product.findFirst({ where: { shopId, name: input.name, brand: input.brand, unit }, select: { id: true } });
    if (duplicate) throw new AppError('RESOURCE_CONFLICT', 'You already have this product (same name, brand and size)');

    const pricePaise = rupeesToPaise(input.price);
    const slug = await uniqueSlug(`${input.name}-${input.brand}-${unit}`);

    const created = await prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          name: input.name, brand: input.brand, slug, unit, categoryId: category.id,
          description: input.description || null,
          mrpPaise: pricePaise, // the shop's own product: its price is the reference price
          shopId, active: true,
        },
      });
      const listing = await tx.shopListing.create({
        data: { shopId, productId: product.id, pricePaise, status: input.quantity > 0 ? 'active' : 'out_of_stock', lowStockThreshold: 5 },
      });
      await tx.inventory.create({ data: { listingId: listing.id, physicalStock: input.quantity, reservedStock: 0 } });
      if (input.quantity > 0) {
        await recordAdjustment(tx, {
          listingId: listing.id, adjustmentType: 'STOCK_RECEIVED', quantityChange: input.quantity,
          previousQty: 0, resultingQty: input.quantity, reason: 'Opening stock', actorId: principal.id,
        });
      }
      return { product, listing };
    });

    return {
      product: toFrontendProduct(created.product),
      listing: {
        id: created.listing.id, shopId, productId: created.product.id, price: paiseToRupees(pricePaise),
        stock: input.quantity, reserved: 0, status: created.listing.status, lowStockThreshold: 5,
      },
    };
  }

  /** Edit a product the caller's shop owns: name, brand, category, size and description. */
  async update(principal: Principal, productId: string, input: Partial<Omit<CreateShopProductInput, 'quantity' | 'price' | 'size'>> & { size?: CreateShopProductInput['size'] | null }) {
    const product = await this.ownedProduct(principal, productId);
    const data: Record<string, unknown> = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.brand !== undefined) data.brand = input.brand;
    if (input.description !== undefined) data.description = input.description || null;
    if (input.size !== undefined) data.unit = input.size ? `${input.size.value} ${input.size.unit}` : '1 unit';
    if (input.categoryId !== undefined) {
      const category = await prisma.category.findFirst({ where: { id: input.categoryId, active: true } });
      if (!category) throw new AppError('VALIDATION_ERROR', 'Choose a valid category', { categoryId: ['Choose a category'] });
      data.categoryId = category.id;
    }
    const name = (data.name as string) ?? product.name;
    const brand = (data.brand as string) ?? product.brand;
    const unit = (data.unit as string) ?? product.unit;
    const duplicate = await prisma.product.findFirst({ where: { shopId: product.shopId, name, brand, unit, active: true, NOT: { id: productId } }, select: { id: true } });
    if (duplicate) throw new AppError('RESOURCE_CONFLICT', 'You already have a product with this name, brand and size');

    // Past orders keep their own copy of name/brand/size, so editing never rewrites order history.
    const updated = await prisma.product.update({ where: { id: productId }, data });
    return toFrontendProduct(updated);
  }

  /**
   * Remove a product from the caller's shop.
   *  - Products with unfinished orders (reserved stock) can't be removed yet.
   *  - Products that were ever ordered are ARCHIVED (hidden everywhere) so order history and reports stay intact.
   *  - Never-ordered products are deleted completely (with their photo).
   * Works for the shop's own products and for platform-catalogue products the shop listed.
   */
  async remove(principal: Principal, productId: string) {
    const listing = await prisma.shopListing.findFirst({
      where: { productId, shopId: { in: principal.shopIds } },
      include: { inventory: true, product: true, _count: { select: { orderItems: true } } },
    });
    if (!listing) throw new AppError('RESOURCE_NOT_FOUND', 'Product not found');
    if ((listing.inventory?.reservedStock ?? 0) > 0) {
      throw new AppError('RESOURCE_CONFLICT', 'This product is in orders that are not finished yet. Complete or reject those orders first.');
    }
    const owned = listing.product.shopId === listing.shopId;
    const everOrdered = listing._count.orderItems > 0;

    if (everOrdered) {
      await prisma.$transaction(async (tx) => {
        await tx.cartItem.deleteMany({ where: { listingId: listing.id } });
        await tx.shopListing.update({ where: { id: listing.id }, data: { status: 'disabled' } });
        if (owned) await tx.product.update({ where: { id: productId }, data: { active: false } });
      });
      return { removed: true, archived: true };
    }

    await prisma.$transaction(async (tx) => {
      await tx.shopListing.delete({ where: { id: listing.id } }); // cart items, stock and its history go with it
      if (owned) await tx.product.delete({ where: { id: productId } });
    });
    if (owned) deleteQuietly(listing.product.imageKey);
    return { removed: true, archived: false };
  }

  private async ownedProduct(principal: Principal, productId: string) {
    const product = await prisma.product.findUnique({ where: { id: productId } });
    // Platform catalogue products and other shops' products look exactly like missing ones.
    if (!product || !product.shopId || !principal.shopIds.includes(product.shopId) || !product.active) {
      throw new AppError('RESOURCE_NOT_FOUND', 'Product not found');
    }
    return product;
  }

  /** Add or replace the photo of a product the caller's shop owns. */
  async uploadPhoto(principal: Principal, productId: string, file: { buffer: Buffer }) {
    const product = await prisma.product.findUnique({ where: { id: productId } });
    // Platform catalogue products and other shops' products look exactly like missing ones.
    if (!product || !product.shopId || !principal.shopIds.includes(product.shopId)) {
      throw new AppError('RESOURCE_NOT_FOUND', 'Product not found');
    }
    const detected = requireFileType(file.buffer, ['image/jpeg', 'image/png', 'image/webp']);
    const key = `products/${productId}/${uuidv4()}.${detected.ext}`;
    await storage.put(key, file.buffer, detected.mime);
    let updated;
    try {
      updated = await prisma.product.update({ where: { id: productId }, data: { imageKey: key, image: null } });
    } catch (error) {
      deleteQuietly(key);
      throw error;
    }
    deleteQuietly(product.imageKey);
    return toFrontendProduct(updated);
  }

  /** Public: a product's uploaded photo (product photos are not sensitive). */
  async readPhoto(productId: string) {
    const product = await prisma.product.findUnique({ where: { id: productId }, select: { imageKey: true } });
    if (!product?.imageKey) throw new AppError('RESOURCE_NOT_FOUND', 'Image not found');
    const data = await storage.get(product.imageKey);
    const ext = product.imageKey.split('.').pop();
    const contentType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    return { data, contentType };
  }
}

export const merchantProductService = new MerchantProductService();
