import type { Prisma } from '@prisma/client';
import { emitToUser } from '../../infrastructure/websocket/index.js';

type Tx = Prisma.TransactionClient;

export interface NotificationInput {
  recipientId: string;
  type: string;
  title: string;
  message: string;
  relatedEntity?: 'order' | 'shop' | 'payment';
  relatedEntityId?: string;
}

/** Persist a notification (inside the caller's transaction, so it exists iff the change committed). */
export async function createNotification(tx: Tx, input: NotificationInput) {
  return tx.notification.create({ data: input });
}

/** Push to the user's live sockets. Call AFTER the transaction commits. Failure is never fatal. */
export function pushNotification(n: { id: string; recipientId: string; type: string; title: string; message: string; relatedEntity: string | null; relatedEntityId: string | null; createdAt: Date }): void {
  try {
    emitToUser(n.recipientId, 'NOTIFICATION_CREATED', {
      id: n.id, type: n.type, title: n.title, message: n.message,
      relatedEntity: n.relatedEntity, relatedEntityId: n.relatedEntityId, createdAt: n.createdAt.toISOString(),
    });
  } catch { /* real-time delivery is best-effort; the row is already stored */ }
}

/** Persist the same notification for every active admin (inside the caller's transaction). Push them after commit. */
export async function notifyAdmins(tx: Tx, input: Omit<NotificationInput, 'recipientId'>) {
  const admins = await tx.user.findMany({
    where: { deletedAt: null, status: 'active', roles: { some: { role: 'ADMIN' } } },
    select: { id: true },
  });
  const created = [];
  for (const a of admins) created.push(await tx.notification.create({ data: { ...input, recipientId: a.id } }));
  return created;
}
