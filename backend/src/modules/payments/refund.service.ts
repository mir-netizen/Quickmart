import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { AppError } from '../../shared/errors/index.js';
import { paiseToRupees, rupeesToPaise } from '../../shared/constants/index.js';
import { isAdmin } from '../../auth/policies.js';
import type { Principal } from '../../auth/principal.js';
import { createNotification, notifyAdmins, pushNotification } from '../notifications/notification.service.js';
import { recordPaymentEvent, type ActorRole } from './payment-events.js';

type Tx = Prisma.TransactionClient;
type Note = Parameters<typeof pushNotification>[0];

/**
 * Refunds. Customers pay the SHOP directly, so the platform never holds the money:
 *   REQUESTED  (created automatically when a paid order is cancelled/rejected, or by an admin)
 *   → APPROVED / REJECTED  (admin decision)
 *   → PROCESSED  (the merchant, or an admin, records the reference of the money sent back)
 * When processed refunds cover the whole payment, the payment and order become REFUNDED.
 */

/** Open a refund inside an existing transaction (used by order cancellation and late payment confirmation). */
export async function createRefundTx(tx: Tx, input: {
  paymentId: string; orderId: string; orderNumber: string; amountPaise: number; reason: string;
  requestedBy: string | null; actorRole: ActorRole;
}): Promise<Note[]> {
  const refund = await tx.refund.create({
    data: {
      paymentId: input.paymentId, orderId: input.orderId, amountPaise: input.amountPaise,
      reason: input.reason, status: 'REQUESTED', requestedBy: input.requestedBy,
    },
  });
  await recordPaymentEvent(tx, {
    paymentId: input.paymentId, orderId: input.orderId, type: 'REFUND_REQUESTED', actorId: input.requestedBy,
    actorRole: input.actorRole, amountPaise: input.amountPaise, note: input.reason,
  });
  return notifyAdmins(tx, {
    type: 'REFUND_REQUESTED', title: 'Refund needs approval',
    message: `₹${paiseToRupees(input.amountPaise)} refund for ${input.orderNumber}: ${input.reason}`,
    relatedEntity: 'payment', relatedEntityId: refund.id,
  });
}

function formatRefund(r: {
  id: string; orderId: string; amountPaise: number; reason: string | null; status: string; refundRef: string | null;
  decisionNote: string | null; createdAt: Date; decidedAt: Date | null; processedAt: Date | null;
  order: { orderNumber: string; shopId: string; customerId: string; shop: { name: string }; customer: { name: string } };
  payment: { method: string; payerRef: string | null };
}) {
  return {
    id: r.id, orderId: r.orderId, orderNumber: r.order.orderNumber,
    shopId: r.order.shopId, shopName: r.order.shop.name, customerId: r.order.customerId, customerName: r.order.customer.name,
    amount: paiseToRupees(r.amountPaise), reason: r.reason || '', status: r.status.toLowerCase(),
    method: r.payment.method, paymentReference: r.payment.payerRef || '', refundRef: r.refundRef || '',
    decisionNote: r.decisionNote || '',
    createdAt: r.createdAt.toISOString(), decidedAt: r.decidedAt?.toISOString() ?? null, processedAt: r.processedAt?.toISOString() ?? null,
  };
}

const REFUND_INCLUDE = {
  order: { select: { orderNumber: true, shopId: true, customerId: true, shop: { select: { name: true } }, customer: { select: { name: true } } } },
  payment: { select: { method: true, payerRef: true } },
} as const;

export class RefundService {
  /** Admins see every refund; merchants only refunds of their own shop's orders. */
  async list(principal: Principal) {
    const refunds = await prisma.refund.findMany({
      where: isAdmin(principal) ? {} : { order: { shopId: { in: principal.shopIds } } },
      include: REFUND_INCLUDE, orderBy: { createdAt: 'desc' }, take: 500,
    });
    return refunds.map(formatRefund);
  }

  /** Admin opens a refund on a paid order (e.g. a dispute after delivery). Partial refunds allowed. */
  async adminCreate(admin: Principal, orderId: string, amountRupees: number, reason: string) {
    const notes = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: orderId }, include: { payments: { include: { refunds: true } } } });
      const payment = order?.payments[0];
      if (!order || !payment) throw new AppError('RESOURCE_NOT_FOUND', 'Order not found');
      if (payment.status !== 'PAID') throw new AppError('VALIDATION_ERROR', 'Only a paid order can be refunded');

      const committed = payment.refunds.filter((r) => r.status !== 'REJECTED').reduce((s, r) => s + r.amountPaise, 0);
      const amountPaise = rupeesToPaise(amountRupees);
      if (amountPaise > payment.amountPaise - committed) {
        throw new AppError('VALIDATION_ERROR', `At most ₹${paiseToRupees(payment.amountPaise - committed)} can still be refunded on this order`);
      }
      return createRefundTx(tx, {
        paymentId: payment.id, orderId: order.id, orderNumber: order.orderNumber, amountPaise, reason,
        requestedBy: admin.id, actorRole: 'ADMIN',
      });
    });
    notes.forEach(pushNotification);
    return this.list(admin);
  }

  /** Admin approves or rejects a requested refund. */
  async decide(admin: Principal, refundId: string, decision: 'APPROVED' | 'REJECTED', note?: string) {
    const notes = await prisma.$transaction(async (tx) => {
      const refund = await tx.refund.findUnique({
        where: { id: refundId },
        include: { order: { select: { orderNumber: true, customerId: true, shop: { select: { merchant: { select: { userId: true } } } } } } },
      });
      if (!refund) throw new AppError('RESOURCE_NOT_FOUND', 'Refund not found');
      const moved = await tx.refund.updateMany({
        where: { id: refundId, status: 'REQUESTED' },
        data: { status: decision, approvedBy: admin.id, decidedAt: new Date(), decisionNote: note ?? null },
      });
      if (moved.count !== 1) throw new AppError('RESOURCE_CONFLICT', `This refund is already ${refund.status.toLowerCase()}`);

      await recordPaymentEvent(tx, {
        paymentId: refund.paymentId, orderId: refund.orderId, type: decision === 'APPROVED' ? 'REFUND_APPROVED' : 'REFUND_REJECTED',
        actorId: admin.id, actorRole: 'ADMIN', amountPaise: refund.amountPaise, note,
      });
      const amount = paiseToRupees(refund.amountPaise);
      const n = refund.order.orderNumber;
      return Promise.all([
        createNotification(tx, {
          recipientId: refund.order.customerId, type: `REFUND_${decision}`,
          title: decision === 'APPROVED' ? 'Refund approved' : 'Refund declined',
          message: decision === 'APPROVED' ? `Your ₹${amount} refund for ${n} was approved. The shop will send it back to you.` : `Your refund for ${n} was declined${note ? `: ${note}` : '.'}`,
          relatedEntity: 'order', relatedEntityId: refund.orderId,
        }),
        createNotification(tx, {
          recipientId: refund.order.shop.merchant.userId, type: `REFUND_${decision}`,
          title: decision === 'APPROVED' ? 'Refund to send' : 'Refund declined',
          message: decision === 'APPROVED' ? `Send ₹${amount} back to the customer for ${n}, then record the refund reference.` : `The refund for ${n} was declined by the platform.`,
          relatedEntity: 'order', relatedEntityId: refund.orderId,
        }),
      ]);
    });
    notes.forEach(pushNotification);
    return this.list(admin);
  }

  /** The shop owner (or an admin) records that the approved amount was sent back to the customer. */
  async markProcessed(principal: Principal, refundId: string, refundRef: string) {
    const notes = await prisma.$transaction(async (tx) => {
      const refund = await tx.refund.findUnique({
        where: { id: refundId },
        include: { payment: { include: { refunds: true } }, order: { select: { id: true, orderNumber: true, shopId: true, customerId: true } } },
      });
      // Other shops' refunds look exactly like missing ones.
      if (!refund || (!isAdmin(principal) && !principal.shopIds.includes(refund.order.shopId))) {
        throw new AppError('RESOURCE_NOT_FOUND', 'Refund not found');
      }
      const moved = await tx.refund.updateMany({
        where: { id: refundId, status: 'APPROVED' },
        data: { status: 'PROCESSED', refundRef, processedBy: principal.id, processedAt: new Date() },
      });
      if (moved.count !== 1) {
        throw new AppError('RESOURCE_CONFLICT', refund.status === 'REQUESTED' ? 'This refund has not been approved yet' : `This refund is already ${refund.status.toLowerCase()}`);
      }
      const role: ActorRole = principal.shopIds.includes(refund.order.shopId) ? 'MERCHANT' : 'ADMIN';
      await recordPaymentEvent(tx, {
        paymentId: refund.paymentId, orderId: refund.orderId, type: 'REFUND_PROCESSED', actorId: principal.id, actorRole: role,
        reference: refundRef, amountPaise: refund.amountPaise,
      });

      // Fully refunded once processed refunds cover the payment.
      const processed = refund.payment.refunds
        .filter((r) => r.status === 'PROCESSED' || r.id === refundId)
        .reduce((s, r) => s + r.amountPaise, 0);
      if (processed >= refund.payment.amountPaise) {
        await tx.payment.update({ where: { id: refund.paymentId }, data: { status: 'REFUNDED' } });
        await tx.order.update({ where: { id: refund.orderId }, data: { paymentStatus: 'REFUNDED' } });
      }
      return [await createNotification(tx, {
        recipientId: refund.order.customerId, type: 'REFUND_PROCESSED', title: 'Refund sent',
        message: `₹${paiseToRupees(refund.amountPaise)} for ${refund.order.orderNumber} was sent back to you (reference ${refundRef}).`,
        relatedEntity: 'order', relatedEntityId: refund.orderId,
      })];
    });
    notes.forEach(pushNotification);
    return this.list(principal);
  }
}

export const refundService = new RefundService();
