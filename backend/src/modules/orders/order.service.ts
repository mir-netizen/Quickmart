import { Prisma } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AppError } from '../../shared/errors/index.js';
import {
  ORDER_TRANSITIONS, paiseToRupees, toFrontendOrderStatus, toFrontendPaymentStatus,
} from '../../shared/constants/index.js';
import { computePlatformFeePaise, deliveryFeePaise } from '../../shared/pricing.js';
import { isWithinOpeningHours } from '../../shared/shop-hours.js';
import { emitToUser, emitToShop, emitToAdmins } from '../../infrastructure/websocket/index.js';
import {
  reserveStock, releaseStock, fulfillStock, refreshListingAvailability, recordAdjustment, lockInventory,
} from '../inventory/inventory.service.js';
import { validateCoupon, redeemCoupon, releaseCoupon } from '../coupons/coupon.service.js';
import { createNotification, pushNotification } from '../notifications/notification.service.js';
import { recordPaymentEvent } from '../payments/payment-events.js';
import { createRefundTx } from '../payments/refund.service.js';

type Tx = Prisma.TransactionClient;

/** Thrown inside the checkout transaction when an earlier attempt with the same idempotency key already committed. */
class IdempotentReplay extends Error {}

const LIST_INCLUDE = {
  items: true,
  shop: { select: { id: true, name: true, image: true } },
  customer: { select: { id: true, name: true, phone: true } },
  statusHistory: { orderBy: { createdAt: 'asc' as const } },
} satisfies Prisma.OrderInclude;

const DETAIL_INCLUDE = { ...LIST_INCLUDE, payments: true } satisfies Prisma.OrderInclude;

/** Orders can only be terminated (cancelled / rejected) while the shop has not started preparing. */
const TERMINABLE: string[] = ['PLACED', 'ACCEPTED'];

function formatOrder(o: Record<string, unknown>) {
  const order = o as {
    id: string; orderNumber: string; customerId: string; shopId: string;
    status: string; paymentStatus: string; paymentMethod: string;
    subtotalPaise: number; discountPaise: number; deliveryFeePaise: number;
    platformFeePaise: number; taxPaise: number; totalPaise: number;
    deliveryAddress: unknown; customerNotes: string | null; couponCode?: string | null;
    etaMinutes: number | null;
    createdAt: Date; updatedAt: Date;
    items?: { id: string; productName: string; brand: string | null; unit: string; productId: string; unitPricePaise: number; mrpPaise: number; quantity: number; lineTotalPaise: number; listingId: string | null }[];
    shop?: { id: string; name: string; image: string | null; etaMax?: number };
    customer?: { id: string; name: string; phone?: string };
    statusHistory?: { newStatus: string; createdAt: Date; notes?: string | null }[];
  };

  const deliveryAddr = (typeof order.deliveryAddress === 'object' && order.deliveryAddress !== null)
    ? order.deliveryAddress as Record<string, unknown>
    : {};
  const addressId = (deliveryAddr.id as string) || '';

  const events = (order.statusHistory || []).map(h => ({
    status: toFrontendOrderStatus(h.newStatus),
    at: h.createdAt instanceof Date ? h.createdAt.toISOString() : String(h.createdAt),
    note: h.notes || toFrontendOrderStatus(h.newStatus).replace(/_/g, ' '),
  }));

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    customerId: order.customerId,
    shopId: order.shopId,
    addressId,
    etaMinutes: order.etaMinutes ?? order.shop?.etaMax ?? 30,
    status: toFrontendOrderStatus(order.status),
    paymentStatus: toFrontendPaymentStatus(order.paymentStatus),
    paymentMethod: order.paymentMethod,
    subtotal: paiseToRupees(order.subtotalPaise),
    discount: paiseToRupees(order.discountPaise),
    deliveryFee: paiseToRupees(order.deliveryFeePaise),
    platformFee: paiseToRupees(order.platformFeePaise),
    tax: paiseToRupees(order.taxPaise),
    total: paiseToRupees(order.totalPaise),
    couponCode: order.couponCode ?? null,
    deliveryAddress: order.deliveryAddress,
    customerNotes: order.customerNotes || '',
    createdAt: order.createdAt instanceof Date ? order.createdAt.toISOString() : String(order.createdAt),
    updatedAt: order.updatedAt instanceof Date ? order.updatedAt.toISOString() : String(order.updatedAt),
    items: (order.items || []).map(i => ({
      id: i.id, productId: i.productId, listingId: i.listingId || '',
      name: i.productName, brand: i.brand || '', unit: i.unit,
      price: paiseToRupees(i.unitPricePaise), mrp: paiseToRupees(i.mrpPaise),
      quantity: i.quantity, lineTotal: paiseToRupees(i.lineTotalPaise),
    })),
    shop: order.shop ? { id: order.shop.id, name: order.shop.name, image: order.shop.image || '' } : undefined,
    customerName: order.customer?.name,
    customerPhone: order.customer?.phone,
    events,
    timeline: events,
  };
}

const STATUS_COPY: Record<string, { title: string; message: (n: string) => string }> = {
  ACCEPTED: { title: 'Order accepted', message: (n) => `The shop accepted order ${n}.` },
  PREPARING: { title: 'Order being prepared', message: (n) => `Order ${n} is being prepared.` },
  READY_FOR_PICKUP: { title: 'Order ready', message: (n) => `Order ${n} is ready.` },
  PICKED_UP: { title: 'Order picked up', message: (n) => `Order ${n} was picked up.` },
  OUT_FOR_DELIVERY: { title: 'Out for delivery', message: (n) => `Order ${n} is on its way.` },
  DELIVERED: { title: 'Order delivered', message: (n) => `Order ${n} was delivered. Enjoy!` },
  REJECTED: { title: 'Order rejected', message: (n) => `The shop could not fulfil order ${n}.` },
  CANCELLED: { title: 'Order cancelled', message: (n) => `Order ${n} was cancelled.` },
};

export interface CreateOrderInput {
  paymentMethod: string;
  addressId: string;
  notes?: string;
  idempotencyKey?: string;
}

export class OrderService {
  // ─── Create ──────────────────────────────────────────────────────────────

  /**
   * Place an order from the customer's cart. Everything happens in ONE transaction:
   *   lock cart → validate shop & items → reserve stock atomically → price server-side → redeem coupon → create order.
   * Any failure rolls back completely (no half-reserved stock, no half-created order).
   * A repeated request with the same idempotency key returns the original order instead of creating another.
   */
  async create(userId: string, input: CreateOrderInput, ownShopIds: string[] = []) {
    if (input.idempotencyKey) {
      const prior = await this.findByIdempotencyKey(userId, input.idempotencyKey);
      if (prior) return { order: prior, replayed: true };
    }

    const orderNumber = await this.allocateOrderNumber();

    try {
      const created = await prisma.$transaction(
        (tx) => this.createInTransaction(tx, userId, input, ownShopIds, orderNumber),
        { timeout: 20_000, maxWait: 10_000 },
      );

      this.emitCreated(created);
      return { order: formatOrder(created.order as unknown as Record<string, unknown>), replayed: false };
    } catch (error) {
      // Two identical requests raced past the early lookup: the second waited on the cart lock and then found the
      // first one's order, or (belt and braces) the unique index rejected it. Either way, return the original order.
      const duplicate = error instanceof IdempotentReplay
        || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002');
      if (input.idempotencyKey && duplicate) {
        const prior = await this.findByIdempotencyKey(userId, input.idempotencyKey);
        if (prior) return { order: prior, replayed: true };
      }
      throw error;
    }
  }

  private async findByIdempotencyKey(userId: string, key: string) {
    const order = await prisma.order.findUnique({
      where: { customerId_idempotencyKey: { customerId: userId, idempotencyKey: key } },
      include: DETAIL_INCLUDE,
    });
    return order ? formatOrder(order as unknown as Record<string, unknown>) : null;
  }

  /** Sequential, gap-tolerant order numbers from an atomic SQL counter (its own tiny transaction). */
  private async allocateOrderNumber(): Promise<string> {
    // One atomic statement: increments and returns the new value, so two checkouts never get the same number.
    const rows = await prisma.$queryRaw<{ n: number | bigint }[]>`
      UPDATE "counters" SET "value" = "value" + 1 WHERE "name" = 'order' RETURNING "value" AS n`;
    if (!rows.length) throw new AppError('INTERNAL_SERVER_ERROR', 'Order number counter is missing');
    return `ORD-${rows[0].n.toString()}`;
  }

  private async createInTransaction(tx: Tx, userId: string, input: CreateOrderInput, ownShopIds: string[], orderNumber: string) {
    // 1. Serialise this customer's checkouts: a double-click or a retry waits here and then finds an empty cart.
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "carts" WHERE "customerId" = ${userId} FOR UPDATE`;
    if (!locked.length) throw new AppError('CART_EMPTY', 'Cart is empty');

    // Holding the lock, re-check the idempotency key: a concurrent identical request may have just committed.
    // (This is the transaction's first non-locking read, so it sees everything committed before the lock was granted.)
    if (input.idempotencyKey) {
      const prior = await tx.order.findUnique({
        where: { customerId_idempotencyKey: { customerId: userId, idempotencyKey: input.idempotencyKey } },
        select: { id: true },
      });
      if (prior) throw new IdempotentReplay();
    }

    const cart = await tx.cart.findUniqueOrThrow({
      where: { id: locked[0].id },
      include: { items: { include: { listing: { include: { product: true } } } } },
    });
    if (cart.items.length === 0) throw new AppError('CART_EMPTY', 'Cart is empty');
    if (!cart.shopId) throw new AppError('VALIDATION_ERROR', 'Cart has no shop assigned');
    if (ownShopIds.includes(cart.shopId)) throw new AppError('FORBIDDEN', 'You cannot order from your own shop');

    // 2. The shop must be approved, open, and inside its opening hours.
    const shop = await tx.shop.findUnique({ where: { id: cart.shopId }, include: { merchant: { select: { userId: true } }, paymentSettings: true } });
    if (!shop) throw new AppError('RESOURCE_NOT_FOUND', 'Shop not found');
    if (shop.approvalStatus === 'SUSPENDED') throw new AppError('SHOP_SUSPENDED', 'This shop is currently suspended');
    if (shop.approvalStatus !== 'APPROVED') throw new AppError('SHOP_NOT_APPROVED', 'This shop is not accepting orders');
    if (shop.operationalStatus !== 'OPEN') throw new AppError('SHOP_CLOSED', 'This shop is currently closed');
    if (env.ENFORCE_SHOP_HOURS && !isWithinOpeningHours(shop.openTime, shop.closeTime, env.SHOP_TIMEZONE)) {
      throw new AppError('SHOP_CLOSED', `This shop is closed right now (open ${shop.openTime} to ${shop.closeTime})`);
    }

    // UPI goes straight to the shop, so the shop must have published where to pay.
    const ps = shop.paymentSettings;
    if (input.paymentMethod === 'upi' && !(ps?.active && (ps.upiId || ps.qrImageKey))) {
      throw new AppError('VALIDATION_ERROR', 'This shop does not accept UPI yet. Choose cash on delivery.');
    }

    const address = await tx.address.findFirst({ where: { id: input.addressId, userId } });
    if (!address) throw new AppError('RESOURCE_NOT_FOUND', 'Delivery address not found');

    // 3. Reserve stock. Sorted by listing id so concurrent checkouts always lock rows in the same order.
    const orderId = uuidv4();
    const lines: Array<{
      listingId: string; productName: string; brand: string | null; unit: string; productId: string;
      unitPricePaise: number; mrpPaise: number; quantity: number; lineTotalPaise: number;
    }> = [];
    let subtotalPaise = 0;

    for (const ci of [...cart.items].sort((a, b) => a.listingId.localeCompare(b.listingId))) {
      const { listing } = ci;
      const name = listing.product.name;
      if (listing.shopId !== cart.shopId || listing.status !== 'active' || !listing.product.active) {
        throw new AppError('PRODUCT_UNAVAILABLE', `${name} is no longer available`);
      }
      if (ci.quantity > env.MAX_CART_ITEM_QUANTITY) {
        throw new AppError('VALIDATION_ERROR', `You can order at most ${env.MAX_CART_ITEM_QUANTITY} of ${name}`);
      }

      if (!(await reserveStock(tx, listing.id, ci.quantity))) {
        // Locking read: a plain read here would return this transaction's older snapshot, not the current stock.
        const inv = await lockInventory(tx, listing.id);
        const available = Math.max(0, (inv?.physicalStock ?? 0) - (inv?.reservedStock ?? 0));
        throw new AppError('INSUFFICIENT_INVENTORY', available > 0 ? `Only ${available} left of ${name}` : `${name} is out of stock`, { listingId: listing.id, available, requested: ci.quantity });
      }

      const after = await tx.inventory.findUniqueOrThrow({ where: { listingId: listing.id } });
      await recordAdjustment(tx, {
        listingId: listing.id, adjustmentType: 'ORDER_RESERVATION', quantityChange: ci.quantity,
        previousQty: after.reservedStock - ci.quantity, resultingQty: after.reservedStock,
        reason: `Reserved for order ${orderNumber}`, actorId: userId, orderId,
      });
      await refreshListingAvailability(tx, listing.id);

      const lineTotalPaise = listing.pricePaise * ci.quantity;
      subtotalPaise += lineTotalPaise;
      lines.push({
        listingId: listing.id, productName: name, brand: listing.product.brand, unit: listing.product.unit,
        productId: listing.productId, unitPricePaise: listing.pricePaise, mrpPaise: listing.product.mrpPaise,
        quantity: ci.quantity, lineTotalPaise,
      });
    }

    // 4. Price everything on the server. Nothing the client sent influences amounts.
    let discountPaise = 0;
    let appliedCoupon: { id: string; code: string; usageLimit: number | null } | null = null;
    if (cart.couponCode) {
      const result = await validateCoupon(tx, cart.couponCode, userId, subtotalPaise);
      discountPaise = result.discountPaise;
      appliedCoupon = { id: result.coupon.id, code: result.coupon.code, usageLimit: result.coupon.usageLimit };
    }
    const feePaise = deliveryFeePaise();
    const totalPaise = subtotalPaise + feePaise - discountPaise;

    // 5. Persist.
    const order = await tx.order.create({
      data: {
        id: orderId, orderNumber, customerId: userId, shopId: cart.shopId,
        status: 'PLACED', paymentStatus: 'PENDING', paymentMethod: input.paymentMethod,
        subtotalPaise, discountPaise, deliveryFeePaise: feePaise, platformFeePaise: computePlatformFeePaise(subtotalPaise),
        taxPaise: 0, totalPaise,
        couponCode: appliedCoupon?.code ?? null,
        deliveryAddress: {
          id: address.id, label: address.label, recipientName: address.recipientName, phone: address.phone,
          line1: address.line1, line2: address.line2, landmark: address.landmark,
          city: address.city, state: address.state, pincode: address.pincode,
        },
        customerNotes: input.notes || null,
        idempotencyKey: input.idempotencyKey ?? null,
        items: { createMany: { data: lines } },
        statusHistory: { create: { previousStatus: null, newStatus: 'PLACED', actorId: userId, notes: 'Order placed' } },
      },
      include: LIST_INCLUDE,
    });

    await tx.payment.create({ data: { orderId, method: input.paymentMethod, status: 'PENDING', amountPaise: totalPaise } });
    if (appliedCoupon) await redeemCoupon(tx, appliedCoupon.id, appliedCoupon.usageLimit, userId, orderId);

    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    await tx.cart.update({ where: { id: cart.id }, data: { shopId: null, couponCode: null } });

    const notification = await createNotification(tx, {
      recipientId: shop.merchant.userId, type: 'ORDER_PLACED', title: 'New order',
      message: `New order ${orderNumber} for ₹${paiseToRupees(totalPaise)}.`, relatedEntity: 'order', relatedEntityId: orderId,
    });

    return { order, shopId: cart.shopId, orderNumber, notification };
  }

  private emitCreated(c: { order: { id: string }; shopId: string; orderNumber: string; notification: Parameters<typeof pushNotification>[0] }) {
    try {
      emitToShop(c.shopId, 'ORDER_CREATED', { orderId: c.order.id, orderNumber: c.orderNumber });
      emitToAdmins('ORDER_CREATED', { orderId: c.order.id, orderNumber: c.orderNumber });
    } catch { /* WebSocket is best-effort */ }
    pushNotification(c.notification);
  }

  // ─── Read ────────────────────────────────────────────────────────────────

  /** List orders. `scope` is mandatory (from src/auth/policies.ts) so nobody can list everything by accident. */
  async list(scope: Prisma.OrderWhereInput, opts: { status?: string; limit?: number; page?: number } = {}) {
    const limit = Math.min(Math.max(opts.limit ?? 200, 1), 200);
    const skip = (Math.max(opts.page ?? 1, 1) - 1) * limit;
    const where: Prisma.OrderWhereInput = { AND: [scope, opts.status ? { status: opts.status.toUpperCase() } : {}] };

    const orders = await prisma.order.findMany({ where, orderBy: { createdAt: 'desc' }, take: limit, skip, include: LIST_INCLUDE });
    return orders.map((o) => formatOrder(o as unknown as Record<string, unknown>));
  }

  /** One order inside `scope`; anything else is reported as not found. */
  async getById(orderId: string, scope: Prisma.OrderWhereInput) {
    const order = await prisma.order.findFirst({ where: { AND: [{ id: orderId }, scope] }, include: DETAIL_INCLUDE });
    if (!order) throw new AppError('RESOURCE_NOT_FOUND', 'Order not found');
    return formatOrder(order as unknown as Record<string, unknown>);
  }

  // ─── Fulfilment (shop side) ──────────────────────────────────────────────

  /**
   * Move an order forward. Only the owning shop may call this (`shopId` is the caller's active shop).
   * Cancellation/rejection are deliberately not reachable here: they release stock via terminate().
   */
  async advanceStatus(orderId: string, newStatus: string, actorId: string, shopId: string) {
    const order = await prisma.order.findFirst({ where: { id: orderId, shopId } });
    if (!order) throw new AppError('RESOURCE_NOT_FOUND', 'Order not found');

    const statusMap: Record<string, string> = {
      accepted: 'ACCEPTED', preparing: 'PREPARING', ready: 'READY_FOR_PICKUP', picked_up: 'PICKED_UP',
      out_for_delivery: 'OUT_FOR_DELIVERY', delivered: 'DELIVERED',
    };
    const next = statusMap[newStatus.toLowerCase()];
    if (!next) throw new AppError('VALIDATION_ERROR', 'Unsupported status');

    if (!(ORDER_TRANSITIONS[order.status] || []).includes(next)) {
      throw new AppError('INVALID_ORDER_TRANSITION', `Cannot transition from '${order.status}' to '${next}'`);
    }
    // Goods never leave the shop for an unconfirmed UPI payment (accepting/preparing is fine).
    if (order.paymentMethod === 'upi' && order.paymentStatus !== 'PAID' && ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(next)) {
      throw new AppError('PAYMENT_VERIFICATION_REQUIRED', 'Confirm the UPI payment before handing over this order');
    }

    const notification = await prisma.$transaction(async (tx) => {
      // Compare-and-set on the previous status: of two racing requests only one moves the order.
      const settledCod = next === 'DELIVERED' && order.paymentMethod === 'cod';
      const moved = await tx.order.updateMany({
        where: { id: orderId, shopId, status: order.status },
        data: { status: next, ...(settledCod ? { paymentStatus: 'PAID' } : {}) },
      });
      if (moved.count !== 1) throw new AppError('INVALID_ORDER_TRANSITION', 'Order was updated by someone else, please refresh');

      await tx.orderStatusHistory.create({ data: { orderId, previousStatus: order.status, newStatus: next, actorId } });

      if (next === 'DELIVERED') {
        const items = await tx.orderItem.findMany({ where: { orderId }, orderBy: { listingId: 'asc' } });
        for (const item of items) {
          if (!item.listingId) continue;
          await fulfillStock(tx, item.listingId, item.quantity);
          const inv = await tx.inventory.findUniqueOrThrow({ where: { listingId: item.listingId } });
          await recordAdjustment(tx, {
            listingId: item.listingId, adjustmentType: 'ORDER_FULFILLMENT', quantityChange: -item.quantity,
            previousQty: inv.physicalStock + item.quantity, resultingQty: inv.physicalStock,
            reason: `Delivered with order ${order.orderNumber}`, actorId, orderId,
          });
          await refreshListingAvailability(tx, item.listingId);
        }
        // Cash on delivery is settled by hand at the door. UPI is confirmed through the payment flow, never by delivery.
        if (settledCod) {
          const payment = await tx.payment.findFirst({ where: { orderId } });
          if (payment && payment.status === 'PENDING') {
            await tx.payment.update({ where: { id: payment.id }, data: { status: 'PAID', verifiedBy: actorId, verifiedAt: new Date() } });
            await recordPaymentEvent(tx, {
              paymentId: payment.id, orderId, type: 'COD_COLLECTED', actorId, actorRole: 'MERCHANT', amountPaise: payment.amountPaise,
            });
          }
        }
      }

      const copy = STATUS_COPY[next];
      return copy
        ? createNotification(tx, { recipientId: order.customerId, type: `ORDER_${next}`, title: copy.title, message: copy.message(order.orderNumber), relatedEntity: 'order', relatedEntityId: orderId })
        : null;
    });

    try {
      const payload = { orderId, status: toFrontendOrderStatus(next) };
      emitToUser(order.customerId, 'ORDER_STATUS_UPDATED', payload);
      emitToShop(order.shopId, 'ORDER_STATUS_UPDATED', payload);
    } catch { /* best-effort */ }
    if (notification) pushNotification(notification);

    return this.getById(orderId, { shopId });
  }

  // ─── Termination (cancel / reject) ───────────────────────────────────────

  /** Customer cancels their own order while the shop hasn't started preparing it. */
  async cancelByCustomer(orderId: string, customerId: string, reason?: string) {
    await this.terminate({ id: orderId, customerId }, 'CANCELLED', reason || 'Cancelled by customer', customerId);
    return this.getById(orderId, { customerId });
  }

  /** Shop rejects an order it cannot fulfil. */
  async reject(orderId: string, reason: string, actorId: string, shopId: string) {
    await this.terminate({ id: orderId, shopId }, 'REJECTED', reason, actorId);
    return this.getById(orderId, { shopId });
  }

  /**
   * System: a UPI order whose customer never reported paying within the window is cancelled so its stock is
   * released. Guarded on the payment still being PENDING at the moment of cancellation.
   */
  async expireUnpaidUpi(orderId: string) {
    await this.terminate(
      { id: orderId, paymentMethod: 'upi', paymentStatus: 'PENDING' },
      'CANCELLED',
      `Payment not received within ${env.UPI_PAYMENT_WINDOW_MINUTES} minutes`,
      null,
    );
  }

  /**
   * The ONLY path that ends an order early. In one transaction it flips the status (compare-and-set),
   * releases every reserved unit exactly once, frees the coupon, closes a pending payment or opens a refund for a
   * paid one, and notifies whoever didn't trigger it. `actorId` null means the system did it.
   */
  private async terminate(where: Prisma.OrderWhereInput, newStatus: 'CANCELLED' | 'REJECTED', reason: string, actorId: string | null) {
    const order = await prisma.order.findFirst({
      where,
      include: { items: true, payments: true, shop: { select: { merchant: { select: { userId: true } } } } },
    });
    if (!order) throw new AppError('RESOURCE_NOT_FOUND', 'Order not found');
    if (!TERMINABLE.includes(order.status)) {
      throw new AppError('INVALID_ORDER_TRANSITION', `An order that is '${order.status.toLowerCase().replace(/_/g, ' ')}' can no longer be ${newStatus === 'CANCELLED' ? 'cancelled' : 'rejected'}`);
    }

    const notifications = await prisma.$transaction(async (tx) => {
      const flipped = await tx.order.updateMany({
        where: { id: order.id, status: { in: TERMINABLE }, paymentStatus: order.paymentStatus },
        data: { status: newStatus, cancellationReason: reason, ...(order.paymentStatus === 'PENDING' ? { paymentStatus: 'CANCELLED' } : {}) },
      });
      // Only the request that actually changed the status may release stock, so a double-click can't release twice.
      if (flipped.count !== 1) throw new AppError('INVALID_ORDER_TRANSITION', 'Order was updated by someone else, please refresh');

      await tx.orderStatusHistory.create({ data: { orderId: order.id, previousStatus: order.status, newStatus, actorId, notes: reason } });

      for (const item of [...order.items].sort((a, b) => (a.listingId ?? '').localeCompare(b.listingId ?? ''))) {
        if (!item.listingId) continue;
        await releaseStock(tx, item.listingId, item.quantity);
        const inv = await tx.inventory.findUniqueOrThrow({ where: { listingId: item.listingId } });
        await recordAdjustment(tx, {
          listingId: item.listingId, adjustmentType: 'ORDER_RELEASE', quantityChange: -item.quantity,
          previousQty: inv.reservedStock + item.quantity, resultingQty: inv.reservedStock,
          reason: `${newStatus === 'CANCELLED' ? 'Cancelled' : 'Rejected'}: order ${order.orderNumber}`, actorId, orderId: order.id,
        });
        await refreshListingAvailability(tx, item.listingId);
      }
      await releaseCoupon(tx, order.id);

      const out: Parameters<typeof pushNotification>[0][] = [];
      const payment = order.payments[0];
      if (payment?.status === 'PENDING') {
        await tx.payment.update({ where: { id: payment.id }, data: { status: 'CANCELLED' } });
        if (actorId === null) {
          await recordPaymentEvent(tx, { paymentId: payment.id, orderId: order.id, type: 'EXPIRED', actorId: null, actorRole: 'SYSTEM', note: reason });
        }
      } else if (payment?.status === 'PAID') {
        // Money already reached the shop: it has to go back (admin approves, shop sends it).
        out.push(...await createRefundTx(tx, {
          paymentId: payment.id, orderId: order.id, orderNumber: order.orderNumber, amountPaise: payment.amountPaise,
          reason: `Order ${newStatus === 'CANCELLED' ? 'cancelled' : 'rejected'}: ${reason}`,
          requestedBy: actorId, actorRole: actorId === null ? 'SYSTEM' : actorId === order.customerId ? 'CUSTOMER' : 'MERCHANT',
        }));
      }
      // A PAYMENT_SUBMITTED payment stays as it is: the shop still checks it, and confirming it opens a refund.

      const copy = STATUS_COPY[newStatus];
      const message = actorId === null ? `Order ${order.orderNumber} was cancelled: ${reason}.` : copy.message(order.orderNumber);
      const recipients = actorId === null
        ? [order.customerId, order.shop.merchant.userId]
        : [actorId === order.customerId ? order.shop.merchant.userId : order.customerId];
      for (const recipientId of recipients) {
        out.push(await createNotification(tx, { recipientId, type: `ORDER_${newStatus}`, title: copy.title, message, relatedEntity: 'order', relatedEntityId: order.id }));
      }
      return out;
    });

    try {
      const payload = { orderId: order.id, status: toFrontendOrderStatus(newStatus) };
      emitToUser(order.customerId, 'ORDER_STATUS_UPDATED', payload);
      emitToShop(order.shopId, 'ORDER_STATUS_UPDATED', payload);
    } catch { /* best-effort */ }
    notifications.forEach(pushNotification);
  }
}

export const orderService = new OrderService();
