import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AppError } from '../../shared/errors/index.js';
import { paiseToRupees } from '../../shared/constants/index.js';
import { deliveryFeePaise } from '../../shared/pricing.js';
import { validateCoupon, normalizeCouponCode } from '../coupons/coupon.service.js';
import { toFrontendProduct } from '../../shared/formatters/product.js';

type Tx = Prisma.TransactionClient;

/** Get (or create) the customer's cart and row-lock it for the rest of the transaction. */
async function lockCart(tx: Tx, customerId: string) {
  await tx.cart.upsert({ where: { customerId }, create: { customerId }, update: {} });
  await tx.$queryRaw`SELECT "id" FROM "carts" WHERE "customerId" = ${customerId} FOR UPDATE`;
  return tx.cart.findUniqueOrThrow({ where: { customerId }, include: { items: true } });
}

async function sellableListing(tx: Tx, listingId: string) {
  const listing = await tx.shopListing.findUnique({
    where: { id: listingId },
    include: { inventory: true, product: true, shop: { select: { id: true, name: true, approvalStatus: true } } },
  });
  // Listings of unapproved/suspended shops are invisible to customers: same answer as "doesn't exist".
  if (!listing || listing.shop.approvalStatus !== 'APPROVED') throw new AppError('RESOURCE_NOT_FOUND', 'Item not found');
  if (listing.status !== 'active' || !listing.product.active) throw new AppError('PRODUCT_UNAVAILABLE', `${listing.product.name} is not available`);
  const available = Math.max(0, (listing.inventory?.physicalStock ?? 0) - (listing.inventory?.reservedStock ?? 0));
  return { listing, available };
}

function assertQuantity(name: string, quantity: number, available: number) {
  if (quantity > env.MAX_CART_ITEM_QUANTITY) throw new AppError('VALIDATION_ERROR', `You can add at most ${env.MAX_CART_ITEM_QUANTITY} of ${name}`);
  if (quantity > available) {
    throw new AppError('INSUFFICIENT_INVENTORY', available > 0 ? `Only ${available} left of ${name}` : `${name} is out of stock`, { available, requested: quantity });
  }
}

export class CartService {
  /** Cart view with server-side pricing. The checkout total is computed the same way. */
  async view(customerId: string) {
    const cart = await prisma.cart.findUnique({
      where: { customerId },
      include: {
        shop: { select: { id: true, name: true } },
        items: { include: { listing: { include: { product: true, inventory: true } } }, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!cart || cart.items.length === 0) {
      return { shopId: null, shopName: null, items: [], couponCode: null, coupon: null, couponError: null, pricing: { subtotal: 0, discount: 0, deliveryFee: 0, total: 0 } };
    }

    const subtotalPaise = cart.items.reduce((sum, ci) => sum + ci.listing.pricePaise * ci.quantity, 0);
    let discountPaise = 0;
    let coupon: { code: string; label: string; amount: number; minSubtotal: number } | null = null;
    let couponError: string | null = null;
    if (cart.couponCode) {
      try {
        const r = await validateCoupon(prisma, cart.couponCode, customerId, subtotalPaise);
        discountPaise = r.discountPaise;
        coupon = { code: r.coupon.code, label: r.coupon.label, amount: paiseToRupees(r.coupon.amountPaise), minSubtotal: paiseToRupees(r.coupon.minSubtotalPaise) };
      } catch (e) {
        couponError = e instanceof AppError ? e.message : 'This coupon cannot be applied';
      }
    }
    const feePaise = deliveryFeePaise();

    return {
      shopId: cart.shopId,
      shopName: cart.shop?.name ?? null,
      // Everything the cart screen shows, so it never needs the whole catalogue.
      items: cart.items.map((ci) => {
        const p = toFrontendProduct(ci.listing.product);
        const available = Math.max(0, (ci.listing.inventory?.physicalStock ?? 0) - (ci.listing.inventory?.reservedStock ?? 0));
        return {
          listingId: ci.listingId, productId: ci.listing.productId, shopId: ci.listing.shopId, quantity: ci.quantity,
          name: p.name, brand: p.brand, unit: p.unit, image: p.image,
          price: paiseToRupees(ci.listing.pricePaise), lineTotal: paiseToRupees(ci.listing.pricePaise * ci.quantity),
          available, onSale: ci.listing.status === 'active' && ci.listing.product.active,
        };
      }),
      couponCode: cart.couponCode,
      coupon,
      couponError,
      pricing: {
        subtotal: paiseToRupees(subtotalPaise),
        discount: paiseToRupees(discountPaise),
        deliveryFee: paiseToRupees(feePaise),
        total: paiseToRupees(subtotalPaise + feePaise - discountPaise),
      },
    };
  }

  /** Add units of an item. A cart holds items from ONE shop; adding from another shop is refused (use replaceAndAdd). */
  async addItem(customerId: string, listingId: string, quantity: number, opts: { replace?: boolean } = {}) {
    await prisma.$transaction(async (tx) => {
      const cart = await lockCart(tx, customerId);
      const { listing, available } = await sellableListing(tx, listingId);

      if (opts.replace) {
        await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
        cart.items = [];
      } else if (cart.items.length > 0 && cart.shopId && cart.shopId !== listing.shopId) {
        const currentShop = await tx.shop.findUnique({ where: { id: cart.shopId }, select: { name: true } });
        throw new AppError('CART_SHOP_MISMATCH', 'CART_SHOP_CONFLICT', { currentShop: currentShop?.name ?? '', nextShop: listing.shop.name });
      }

      const existing = cart.items.find((i) => i.listingId === listingId);
      const nextQty = (existing?.quantity ?? 0) + quantity;
      assertQuantity(listing.product.name, nextQty, available);

      await tx.cart.update({
        where: { id: cart.id },
        data: { shopId: listing.shopId, ...(opts.replace || cart.shopId !== listing.shopId ? { couponCode: null } : {}) },
      });
      if (existing) await tx.cartItem.update({ where: { id: existing.id }, data: { quantity: nextQty } });
      else await tx.cartItem.create({ data: { cartId: cart.id, listingId, quantity } });
    });
    return this.view(customerId);
  }

  /** Set an item's quantity (0 removes it). */
  async setQuantity(customerId: string, listingId: string, quantity: number) {
    await prisma.$transaction(async (tx) => {
      const cart = await lockCart(tx, customerId);
      const existing = cart.items.find((i) => i.listingId === listingId);
      if (!existing) {
        if (quantity === 0) return;
        throw new AppError('RESOURCE_NOT_FOUND', 'Item is not in your cart');
      }

      if (quantity === 0) {
        await tx.cartItem.delete({ where: { id: existing.id } });
        if (cart.items.length === 1) await tx.cart.update({ where: { id: cart.id }, data: { shopId: null, couponCode: null } });
        return;
      }

      // Lowering a quantity is always allowed; raising it must fit what's in stock.
      if (quantity > existing.quantity) {
        const { listing, available } = await sellableListing(tx, listingId);
        assertQuantity(listing.product.name, quantity, available);
      }
      await tx.cartItem.update({ where: { id: existing.id }, data: { quantity } });
    });
    return this.view(customerId);
  }

  async applyCoupon(customerId: string, rawCode: string) {
    const code = normalizeCouponCode(rawCode);
    const cart = await prisma.cart.findUnique({ where: { customerId }, include: { items: { include: { listing: true } } } });
    if (!cart || cart.items.length === 0) throw new AppError('CART_EMPTY', 'Add items before applying a coupon');

    const subtotalPaise = cart.items.reduce((sum, ci) => sum + ci.listing.pricePaise * ci.quantity, 0);
    const { coupon } = await validateCoupon(prisma, code, customerId, subtotalPaise);
    await prisma.cart.update({ where: { id: cart.id }, data: { couponCode: coupon.code } });
    return this.view(customerId);
  }

  async removeCoupon(customerId: string) {
    await prisma.cart.updateMany({ where: { customerId }, data: { couponCode: null } });
    return this.view(customerId);
  }

  async clear(customerId: string) {
    await prisma.$transaction(async (tx) => {
      const cart = await tx.cart.findUnique({ where: { customerId } });
      if (!cart) return;
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await tx.cart.update({ where: { id: cart.id }, data: { shopId: null, couponCode: null } });
    });
    return this.view(customerId);
  }
}

export const cartService = new CartService();
