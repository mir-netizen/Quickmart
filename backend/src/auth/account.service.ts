import { prisma } from '../config/database.js';
import { AppError } from '../shared/errors/index.js';
import { disconnectUser } from '../infrastructure/websocket/index.js';
import type { Principal } from './principal.js';
import { isAdmin } from './policies.js';

/** Revoke every refresh session of a user (they must sign in again once their access token lapses). */
export async function revokeAllSessions(userId: string): Promise<void> {
  await prisma.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
}

/**
 * Suspend or re-activate an account. Suspension takes effect immediately:
 * the principal resolver refuses suspended users, sessions are revoked, and live sockets are closed.
 */
export async function setAccountStatus(actor: Principal, targetUserId: string, status: 'active' | 'suspended'): Promise<void> {
  if (!isAdmin(actor)) throw new AppError('FORBIDDEN', 'Only administrators can change account status');
  if (actor.id === targetUserId && status === 'suspended') {
    throw new AppError('VALIDATION_ERROR', 'You cannot suspend your own account');
  }

  await prisma.$transaction(async (tx) => {
    const target = await tx.user.findFirst({ where: { id: targetUserId, deletedAt: null }, select: { id: true } });
    if (!target) throw new AppError('RESOURCE_NOT_FOUND', 'User not found');

    await tx.user.update({ where: { id: targetUserId }, data: { status } });
    if (status === 'suspended') {
      await tx.session.updateMany({ where: { userId: targetUserId, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: status === 'suspended' ? 'USER_SUSPENDED' : 'USER_REACTIVATED',
        targetType: 'user',
        targetId: targetUserId,
      },
    });
  });

  if (status === 'suspended') disconnectUser(targetUserId);
}
