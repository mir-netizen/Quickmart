import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AppError } from '../../shared/errors/index.js';
import { paiseToRupees, toFrontendOrderStatus, toFrontendPaymentStatus } from '../../shared/constants/index.js';
import { isAdmin, orderVisibilityScope } from '../../auth/policies.js';
import type { Principal } from '../../auth/principal.js';
import { emitToShop, emitToUser } from '../../infrastructure/websocket/index.js';
import { createNotification, pushNotification } from '../notifications/notification.service.js';
import { recordPaymentEvent, type ActorRole } from './payment-events.js';
import { createRefundTx } from './refund.service.js';

type Note = Parameters<typeof pushNotification>[0];

/** UPI transaction reference (UTR / "UPI Ref No."): 12 digits in every UPI app. */
export const UTR_PATTERN = /^\d{12}$/;

const ENDED = ['CANCELLED', 'REJECTED'];

/** upi://pay deep link: opens the customer's UPI app with payee, amount and note pre-filled (mobile). */
function upiLink(upiId: string, payee: string, amountPaise: number, orderNumber: string): string {
  const q = (v: string) => encodeURIComponent(v);
  return `upi://pay?pa=${upiId}&pn=${q(payee)}&am=${(amountPaise / 100).toFixed(2)}&cu=INR&tn=${q(`OneClick ${orderNumber}`)}`;
}

/**
 * Direct-to-shop UPI payments.
 *   PENDING ──customer submits UTR──▶ PAYMENT_SUBMITTED ──shop confirms money arrived──▶ PAID
 *                                         └──shop: "not received"──▶ PENDING (customer may resubmit)
 * A customer-submitted reference is NEVER proof of payment on its own; only the shop (or an admin) can confirm.
 * Every step is appended to payment_events.
 */
export class PaymentService {
  /** Payment details + instructions for an order the caller is a party to. */
  async view(principal: Principal, orderId: string) {
    const order = await prisma.order.findFirst({
      where: { AND: [{ id: orderId }, orderVisibilityScope(principal)] },
      include: {
        payments: { include: { events: { orderBy: { createdAt: 'asc' } }, refunds: { orderBy: { createdAt: 'asc' } } } },
        shop: { select: { id: true, name: true, paymentSettings: true } },
      },
    });
    const payment = order?.payments[0];
    if (!order || !payment) throw new AppError('RESOURCE_NOT_FOUND', 'Order not found');

    const isCustomer = order.customerId === principal.id;
    const settings = order.shop.paymentSettings;
    const awaiting = order.paymentMethod === 'upi' && payment.status === 'PENDING' && !ENDED.includes(order.status);

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      orderStatus: toFrontendOrderStatus(order.status),
      method: order.paymentMethod,
      status: toFrontendPaymentStatus(payment.status),
      amount: paiseToRupees(payment.amountPaise),
      reference: payment.payerRef || '',
      submittedAt: payment.submittedAt?.toISOString() ?? null,
      verifiedAt: payment.verifiedAt?.toISOString() ?? null,
      rejectionReason: payment.status === 'PENDING' ? payment.failureReason || '' : '',
      canSubmit: isCustomer && awaiting,
      payBy: awaiting ? new Date(payment.updatedAt.getTime() + env.UPI_PAYMENT_WINDOW_MINUTES * 60_000).toISOString() : null,
      instructions: order.paymentMethod === 'upi' && settings?.active
        ? {
            payeeName: settings.displayName || order.shop.name,
            upiId: settings.upiId || '',
            hasQr: Boolean(settings.qrImageKey),
            qrPath: settings.qrImageKey ? `/shops/${order.shop.id}/payment-qr` : null,
            upiLink: settings.upiId ? upiLink(settings.upiId, settings.displayName || order.shop.name, payment.amountPaise, order.orderNumber) : null,
          }
        : null,
      events: payment.events.map((e) => ({
        type: e.type, actorRole: e.actorRole, reference: e.reference || '', note: e.note || '',
        amount: e.amountPaise === null ? null : paiseToRupees(e.amountPaise), at: e.createdAt.toISOString(),
      })),
      refunds: payment.refunds.map((r) => ({
        id: r.id, amount: paiseToRupees(r.amountPaise), reason: r.reason || '', status: r.status.toLowerCase(),
        refundRef: r.refundRef || '', decisionNote: r.decisionNote || '', createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  /** Customer reports a UPI payment by its 12-digit reference. */
  async submit(customerId: string, orderId: string, utr: string) {
    const order = await prisma.order.findFirst({
      where: { id: orderId, customerId },
      include: { payments: true, shop: { select: { merchant: { select: { userId: true } } } } },
    });
    const payment = order?.payments[0];
    if (!order || !payment) throw new AppError('RESOURCE_NOT_FOUND', 'Order not found');
    if (order.paymentMethod !== 'upi') throw new AppError('VALIDATION_ERROR', 'Only UPI orders need a payment reference');
    if (ENDED.includes(order.status)) throw new AppError('INVALID_PAYMENT_TRANSITION', 'This order was cancelled');
    if (payment.status === 'PAYMENT_SUBMITTED') throw new AppError('INVALID_PAYMENT_TRANSITION', 'Payment already submitted; waiting for the shop to confirm');
    if (payment.status !== 'PENDING') throw new AppError('INVALID_PAYMENT_TRANSITION', `This payment is already ${payment.status.toLowerCase()}`);

    // A reference can only ever belong to one order (also enforced by a unique index on payments.payerRef).
    const usedElsewhere = await prisma.paymentEvent.findFirst({ where: { reference: utr, type: 'SUBMITTED', orderId: { not: orderId } }, select: { id: true } });
    if (usedElsewhere) throw new AppError('RESOURCE_CONFLICT', 'This UPI reference was already used for another order');

    let note: Note;
    try {
      note = await prisma.$transaction(async (tx) => {
        const moved = await tx.payment.updateMany({
          where: { id: payment.id, status: 'PENDING' },
          data: { status: 'PAYMENT_SUBMITTED', payerRef: utr, submittedAt: new Date(), failureReason: null },
        });
        if (moved.count !== 1) throw new AppError('INVALID_PAYMENT_TRANSITION', 'Payment was updated by someone else, please refresh');
        await tx.order.update({ where: { id: order.id }, data: { paymentStatus: 'PAYMENT_SUBMITTED' } });
        await recordPaymentEvent(tx, {
          paymentId: payment.id, orderId: order.id, type: 'SUBMITTED', actorId: customerId, actorRole: 'CUSTOMER',
          reference: utr, amountPaise: payment.amountPaise,
        });
        return createNotification(tx, {
          recipientId: order.shop.merchant.userId, type: 'PAYMENT_SUBMITTED', title: 'Check a UPI payment',
          message: `Customer reports paying ₹${paiseToRupees(payment.amountPaise)} for ${order.orderNumber} (UPI ref ending ${utr.slice(-4)}). Confirm once it shows in your account.`,
          relatedEntity: 'order', relatedEntityId: order.id,
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError('RESOURCE_CONFLICT', 'This UPI reference was already used for another order');
      }
      throw error;
    }

    pushNotification(note);
    this.emit(order.customerId, order.shopId, order.id, 'submitted');
    return this.view({ id: customerId, roles: ['CUSTOMER'], status: 'active', shopIds: [], shopId: null }, order.id);
  }

  /**
   * Shop confirms the money arrived (or an admin overrides). Admins may also confirm a payment the customer never
   * reported (note required). If the order was cancelled meanwhile, a refund is opened automatically.
   */
  async confirm(principal: Principal, orderId: string, note?: string) {
    const { order, payment, role } = await this.loadForShopAction(principal, orderId);
    const allowed = role === 'ADMIN' ? ['PAYMENT_SUBMITTED', 'PENDING'] : ['PAYMENT_SUBMITTED'];
    if (!allowed.includes(payment.status)) {
      throw new AppError('INVALID_PAYMENT_TRANSITION', payment.status === 'PENDING' ? 'The customer has not submitted a payment yet' : `This payment is already ${payment.status.toLowerCase()}`);
    }
    if (role === 'ADMIN' && payment.status === 'PENDING' && !note) {
      throw new AppError('VALIDATION_ERROR', 'Add a note explaining how the payment was verified');
    }

    const notes = await prisma.$transaction(async (tx) => {
      const moved = await tx.payment.updateMany({
        where: { id: payment.id, status: payment.status },
        data: { status: 'PAID', verifiedBy: principal.id, verifiedAt: new Date(), failureReason: null },
      });
      if (moved.count !== 1) throw new AppError('INVALID_PAYMENT_TRANSITION', 'Payment was updated by someone else, please refresh');
      await tx.order.update({ where: { id: order.id }, data: { paymentStatus: 'PAID' } });
      await recordPaymentEvent(tx, {
        paymentId: payment.id, orderId: order.id, type: 'CONFIRMED', actorId: principal.id, actorRole: role,
        reference: payment.payerRef, amountPaise: payment.amountPaise, note,
      });

      const out: Note[] = [await createNotification(tx, {
        recipientId: order.customerId, type: 'PAYMENT_CONFIRMED', title: 'Payment received',
        message: `The shop confirmed your ₹${paiseToRupees(payment.amountPaise)} payment for ${order.orderNumber}.`,
        relatedEntity: 'order', relatedEntityId: order.id,
      })];
      // Money arrived for an order that no longer exists: it must go back.
      if (ENDED.includes(order.status)) {
        out.push(...await createRefundTx(tx, {
          paymentId: payment.id, orderId: order.id, orderNumber: order.orderNumber, amountPaise: payment.amountPaise,
          reason: 'Payment confirmed after the order was cancelled', requestedBy: null, actorRole: 'SYSTEM',
        }));
      }
      return out;
    });

    notes.forEach(pushNotification);
    this.emit(order.customerId, order.shopId, order.id, 'paid');
    return this.view(principal, order.id);
  }

  /** Shop says the money did NOT arrive. The reference is released and the customer may submit again. */
  async reject(principal: Principal, orderId: string, reason: string) {
    const { order, payment, role } = await this.loadForShopAction(principal, orderId);
    if (payment.status !== 'PAYMENT_SUBMITTED') throw new AppError('INVALID_PAYMENT_TRANSITION', 'There is no submitted payment to reject');

    const note = await prisma.$transaction(async (tx) => {
      const moved = await tx.payment.updateMany({
        where: { id: payment.id, status: 'PAYMENT_SUBMITTED' },
        data: { status: 'PENDING', payerRef: null, submittedAt: null, failureReason: reason },
      });
      if (moved.count !== 1) throw new AppError('INVALID_PAYMENT_TRANSITION', 'Payment was updated by someone else, please refresh');
      await tx.order.update({ where: { id: order.id }, data: { paymentStatus: 'PENDING' } });
      await recordPaymentEvent(tx, {
        paymentId: payment.id, orderId: order.id, type: 'REJECTED', actorId: principal.id, actorRole: role,
        reference: payment.payerRef, amountPaise: payment.amountPaise, note: reason,
      });
      return createNotification(tx, {
        recipientId: order.customerId, type: 'PAYMENT_REJECTED', title: 'Payment not received',
        message: `The shop could not find your payment for ${order.orderNumber}: ${reason}. Check the reference and submit it again.`,
        relatedEntity: 'order', relatedEntityId: order.id,
      });
    });

    pushNotification(note);
    this.emit(order.customerId, order.shopId, order.id, 'pending');
    return this.view(principal, order.id);
  }

  /** Receipt for a settled order, built only from the platform's own records. */
  async receipt(principal: Principal, orderId: string) {
    const order = await prisma.order.findFirst({
      where: { AND: [{ id: orderId }, orderVisibilityScope(principal)] },
      include: {
        items: true, payments: { include: { refunds: { where: { status: 'PROCESSED' } } } },
        customer: { select: { name: true, phone: true } },
        shop: { select: { name: true, address: true, city: true, pincode: true, phone: true, merchant: { select: { businessName: true, gstNumber: true } } } },
      },
    });
    const payment = order?.payments[0];
    if (!order || !payment) throw new AppError('RESOURCE_NOT_FOUND', 'Order not found');
    if (!['PAID', 'REFUNDED'].includes(payment.status)) throw new AppError('VALIDATION_ERROR', 'A receipt is available once the payment is confirmed');

    return {
      receiptNumber: `RCPT-${order.orderNumber.replace(/^ORD-/, '')}`,
      issuedAt: (payment.verifiedAt ?? order.updatedAt).toISOString(),
      orderNumber: order.orderNumber,
      orderedAt: order.createdAt.toISOString(),
      shop: {
        name: order.shop.name, legalName: order.shop.merchant.businessName || order.shop.name,
        address: `${order.shop.address}, ${order.shop.city} ${order.shop.pincode}`, phone: order.shop.phone,
        gstNumber: order.shop.merchant.gstNumber || null,
      },
      customer: { name: order.customer.name, phone: order.customer.phone },
      items: order.items.map((i) => ({ name: i.productName, unit: i.unit, quantity: i.quantity, unitPrice: paiseToRupees(i.unitPricePaise), lineTotal: paiseToRupees(i.lineTotalPaise) })),
      subtotal: paiseToRupees(order.subtotalPaise),
      discount: paiseToRupees(order.discountPaise),
      couponCode: order.couponCode,
      deliveryFee: paiseToRupees(order.deliveryFeePaise),
      total: paiseToRupees(order.totalPaise),
      payment: {
        method: order.paymentMethod, reference: payment.payerRef || '', status: toFrontendPaymentStatus(payment.status),
        confirmedAt: payment.verifiedAt?.toISOString() ?? null,
      },
      refunds: payment.refunds.map((r) => ({ amount: paiseToRupees(r.amountPaise), reference: r.refundRef || '', processedAt: r.processedAt?.toISOString() ?? null })),
    };
  }

  /** Admins see everything; merchants only their own shop's payments. */
  async list(principal: Principal) {
    const payments = await prisma.payment.findMany({
      where: isAdmin(principal) ? {} : { order: { shopId: { in: principal.shopIds } } },
      include: { order: { select: { id: true, orderNumber: true, shopId: true, customerId: true, status: true } } },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    return payments.map((p) => ({
      id: p.id, orderId: p.orderId, orderNumber: p.order.orderNumber, orderStatus: toFrontendOrderStatus(p.order.status),
      customerId: p.order.customerId, shopId: p.order.shopId,
      method: p.method, status: toFrontendPaymentStatus(p.status), amount: paiseToRupees(p.amountPaise),
      payerRef: p.payerRef || '', submittedAt: p.submittedAt?.toISOString() ?? null, verifiedAt: p.verifiedAt?.toISOString() ?? null,
      createdAt: p.createdAt.toISOString(),
    }));
  }

  // ─── helpers ─────────────────────────────────────────────────────────────

  /** The owning shop acts as MERCHANT; an admin who doesn't own it acts as ADMIN; anyone else gets 404. */
  private async loadForShopAction(principal: Principal, orderId: string) {
    const order = await prisma.order.findUnique({ where: { id: orderId }, include: { payments: true } });
    const owns = !!order && principal.shopIds.includes(order.shopId);
    if (!order || (!owns && !isAdmin(principal))) throw new AppError('RESOURCE_NOT_FOUND', 'Order not found');
    const payment = order.payments[0];
    if (!payment) throw new AppError('RESOURCE_NOT_FOUND', 'Payment not found');
    if (order.paymentMethod !== 'upi') throw new AppError('VALIDATION_ERROR', 'Cash payments are settled when the order is delivered');
    const role: ActorRole = owns ? 'MERCHANT' : 'ADMIN';
    return { order, payment, role };
  }

  private emit(customerId: string, shopId: string, orderId: string, status: string) {
    try {
      emitToUser(customerId, 'PAYMENT_STATUS_UPDATED', { orderId, status });
      emitToShop(shopId, 'PAYMENT_STATUS_UPDATED', { orderId, status });
    } catch { /* best-effort */ }
  }
}

export const paymentService = new PaymentService();
