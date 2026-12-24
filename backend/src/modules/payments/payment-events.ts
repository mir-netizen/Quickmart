import type { Prisma } from '@prisma/client';

type Tx = Prisma.TransactionClient;

export type ActorRole = 'CUSTOMER' | 'MERCHANT' | 'ADMIN' | 'SYSTEM';
export type PaymentEventType =
  | 'SUBMITTED' | 'CONFIRMED' | 'REJECTED' | 'EXPIRED' | 'COD_COLLECTED'
  | 'REFUND_REQUESTED' | 'REFUND_APPROVED' | 'REFUND_REJECTED' | 'REFUND_PROCESSED';

/** Append one entry to the payment's audit trail (inside the caller's transaction). Entries are never edited. */
export async function recordPaymentEvent(tx: Tx, e: {
  paymentId: string; orderId: string; type: PaymentEventType; actorId: string | null; actorRole: ActorRole;
  reference?: string | null; amountPaise?: number | null; note?: string | null;
}): Promise<void> {
  await tx.paymentEvent.create({
    data: {
      paymentId: e.paymentId, orderId: e.orderId, type: e.type, actorId: e.actorId, actorRole: e.actorRole,
      reference: e.reference ?? null, amountPaise: e.amountPaise ?? null, note: e.note?.slice(0, 500) ?? null,
    },
  });
}
