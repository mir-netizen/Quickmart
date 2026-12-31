import { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/database.js';
import { AppError } from '../../shared/errors/index.js';
import { authenticate, authorize } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { disconnectUser } from '../../infrastructure/websocket/index.js';
import { anonymizeUser, formatRequest } from '../account/account.service.js';
import { createNotification, pushNotification } from '../notifications/notification.service.js';

const OPEN_ORDERS = ['PLACED', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'PICKED_UP', 'OUT_FOR_DELIVERY'];

/**
 * Close a shop owner's account (admin, on the owner's request).
 * Refused while the shop still has unfinished orders, payments waiting for confirmation, or refunds not yet sent:
 * those obligations must be settled first. Then every shop of the owner is suspended and hidden, its products
 * taken off sale, and the owner's personal data erased. Shops, products and orders stay for the records.
 */
async function closeMerchantAccount(adminId: string, requestId: string, note: string | undefined, ip?: string) {
  const request = await prisma.accountRequest.findUnique({
    where: { id: requestId },
    include: { user: { select: { id: true, name: true, roles: true, merchantProfile: { select: { shops: { select: { id: true, name: true } } } } } } },
  });
  if (!request) throw new AppError('RESOURCE_NOT_FOUND', 'Request not found');
  if (request.status !== 'OPEN') throw new AppError('RESOURCE_CONFLICT', `This request is already ${request.status.toLowerCase()}`);
  if (request.user.roles.some((r) => r.role === 'ADMIN')) throw new AppError('FORBIDDEN', 'Administrator accounts cannot be closed this way');

  const shopIds = request.user.merchantProfile?.shops.map((s) => s.id) ?? [];
  const [openOrders, waitingPayments, pendingRefunds] = await Promise.all([
    prisma.order.count({ where: { shopId: { in: shopIds }, status: { in: OPEN_ORDERS } } }),
    prisma.payment.count({ where: { status: 'PAYMENT_SUBMITTED', order: { shopId: { in: shopIds } } } }),
    prisma.refund.count({ where: { status: { in: ['REQUESTED', 'APPROVED'] }, order: { shopId: { in: shopIds } } } }),
  ]);
  const blockers = [
    openOrders && `${openOrders} unfinished order(s)`,
    waitingPayments && `${waitingPayments} UPI payment(s) waiting for the shop to confirm`,
    pendingRefunds && `${pendingRefunds} refund(s) not yet sent to customers`,
  ].filter(Boolean);
  if (blockers.length) throw new AppError('RESOURCE_CONFLICT', `Settle these first: ${blockers.join(', ')}`);

  await prisma.$transaction(async (tx) => {
    const moved = await tx.accountRequest.updateMany({
      where: { id: requestId, status: 'OPEN' },
      data: { status: 'COMPLETED', resolvedBy: adminId, resolvedAt: new Date(), resolutionNote: note ?? null },
    });
    if (moved.count !== 1) throw new AppError('RESOURCE_CONFLICT', 'Request was updated by someone else, please refresh');
    if (shopIds.length) {
      await tx.shop.updateMany({ where: { id: { in: shopIds } }, data: { approvalStatus: 'SUSPENDED', operationalStatus: 'CLOSED', rejectionReason: 'Account closed at the owner\'s request' } });
      await tx.shopListing.updateMany({ where: { shopId: { in: shopIds } }, data: { status: 'disabled' } });
      await tx.cartItem.deleteMany({ where: { listing: { shopId: { in: shopIds } } } });
      await tx.cart.updateMany({ where: { shopId: { in: shopIds } }, data: { shopId: null, couponCode: null } });
    }
    await anonymizeUser(tx, request.userId, 'Closed shop account');
    await tx.auditLog.create({ data: { actorId: adminId, action: 'MERCHANT_ACCOUNT_CLOSED', targetType: 'user', targetId: request.userId, ipAddress: ip?.slice(0, 45), metadata: { requestId, shopIds } } });
  });
  disconnectUser(request.userId);
}

async function declineRequest(adminId: string, requestId: string, note: string) {
  const request = await prisma.accountRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new AppError('RESOURCE_NOT_FOUND', 'Request not found');
  const notification = await prisma.$transaction(async (tx) => {
    const moved = await tx.accountRequest.updateMany({
      where: { id: requestId, status: 'OPEN' },
      data: { status: 'DECLINED', resolvedBy: adminId, resolvedAt: new Date(), resolutionNote: note },
    });
    if (moved.count !== 1) throw new AppError('RESOURCE_CONFLICT', `This request is already ${request.status.toLowerCase()}`);
    await tx.auditLog.create({ data: { actorId: adminId, action: 'ACCOUNT_CLOSURE_DECLINED', targetType: 'user', targetId: request.userId, metadata: { requestId, note } } });
    return createNotification(tx, { recipientId: request.userId, type: 'ACCOUNT_CLOSURE_DECLINED', title: 'Closure request answered', message: `The platform did not close your account: ${note}` });
  });
  pushNotification(notification);
}

const handle = (fn: (req: Request) => Promise<unknown>) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.json({ success: true, data: await fn(req) });
  } catch (error) { next(error); }
};

async function list(status?: string) {
  const rows = await prisma.accountRequest.findMany({
    where: status ? { status: status.toUpperCase() } : {},
    orderBy: { createdAt: 'desc' }, take: 200,
    include: { user: { select: { id: true, name: true, phone: true, deletedAt: true, merchantProfile: { select: { shops: { select: { id: true, name: true, approvalStatus: true } } } } } } },
  });
  return rows.map((r) => ({
    ...formatRequest(r),
    user: { id: r.user.id, name: r.user.name, phone: r.user.deletedAt ? '' : r.user.phone },
    shops: r.user.merchantProfile?.shops.map((s) => ({ id: s.id, name: s.name, status: s.approvalStatus.toLowerCase() })) ?? [],
  }));
}

const noteSchema = z.object({ note: z.string().trim().max(500).optional() });
const declineSchema = z.object({ note: z.string().trim().min(3, 'Tell the owner why').max(500) });

const router = Router();
const adminOnly = [authenticate, authorize('ADMIN')];
router.get('/', ...adminOnly, handle((req) => list(typeof req.query.status === 'string' ? req.query.status : undefined)));
router.post('/:id/close-account', ...adminOnly, validate(noteSchema), handle(async (req) => {
  await closeMerchantAccount(req.user!.id, req.params.id as string, req.body.note, req.ip);
  return list();
}));
router.post('/:id/decline', ...adminOnly, validate(declineSchema), handle(async (req) => {
  await declineRequest(req.user!.id, req.params.id as string, req.body.note);
  return list();
}));

export { router as accountRequestRoutes };
