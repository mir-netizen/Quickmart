import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/database.js';
import { AppError } from '../../shared/errors/index.js';
import type { Prisma } from '@prisma/client';
import { paiseToRupees, toFrontendOrderStatus, toFrontendPaymentStatus, toFrontendShopStatus } from '../../shared/constants/index.js';
import { platformFeeRate } from '../../shared/pricing.js';
import { dailySeries, istDayStart, liveTotalsSince } from '../../shared/metrics.js';
import { pageParams } from '../orders/order.controller.js';
import { createNotification, pushNotification } from '../notifications/notification.service.js';
import { REQUIRED_DOCUMENTS, REVERIFY_REASON } from '../shops/shop-setup.service.js';
import { shopDocumentsRequired } from '../../config/env.js';
import { emitToUser, emitToAdmins } from '../../infrastructure/websocket/index.js';
import { parsePagination, paginationMeta } from '../../shared/utils/index.js';
import { toFrontendUser, USER_INCLUDE } from '../../shared/formatters/user.js';

export class AdminController {
  /** Platform analytics: every figure is aggregated from real data by the database. */
  async analytics(_req: Request, res: Response, next: NextFunction) {
    try {
      const live = { status: { notIn: ['CANCELLED', 'REJECTED'] } };
      const [customers, merchants, activeShops, pendingShops, allLive, delivered, today, last7Days, topShopRows, topProductRows] = await Promise.all([
        prisma.user.count({ where: { deletedAt: null, roles: { some: { role: 'CUSTOMER' } } } }),
        prisma.user.count({ where: { deletedAt: null, roles: { some: { role: 'MERCHANT' } } } }),
        prisma.shop.count({ where: { approvalStatus: 'APPROVED' } }),
        prisma.shop.count({ where: { approvalStatus: 'PENDING' } }),
        prisma.order.aggregate({ where: live, _count: { _all: true }, _sum: { totalPaise: true } }),
        prisma.order.aggregate({ where: { status: 'DELIVERED' }, _count: { _all: true }, _sum: { totalPaise: true, platformFeePaise: true } }),
        liveTotalsSince(istDayStart(0)),
        dailySeries(7),
        prisma.order.groupBy({ by: ['shopId'], where: live, _count: { _all: true }, _sum: { totalPaise: true }, orderBy: { _sum: { totalPaise: 'desc' } }, take: 10 }),
        prisma.orderItem.groupBy({
          by: ['productId', 'productName', 'brand'], where: { order: live },
          _sum: { quantity: true, lineTotalPaise: true }, orderBy: { _sum: { quantity: 'desc' } }, take: 10,
        }),
      ]);
      const shops = await prisma.shop.findMany({ where: { id: { in: topShopRows.map((r) => r.shopId) } }, select: { id: true, name: true, rating: true } });
      const lowStock = await prisma.$queryRaw<{ listingId: string; productName: string; shopName: string; available: bigint }[]>`
        SELECT l."id" AS "listingId", p."name" AS "productName", s."name" AS "shopName", (i."physicalStock" - i."reservedStock") AS "available"
          FROM "shop_listings" l JOIN "inventory" i ON i."listingId" = l."id" JOIN "products" p ON p."id" = l."productId" JOIN "shops" s ON s."id" = l."shopId"
         WHERE s."approvalStatus" = 'APPROVED' AND l."status" <> 'disabled' AND i."physicalStock" - i."reservedStock" <= l."lowStockThreshold"
         ORDER BY "available" ASC LIMIT 6`;
      const gmvPaise = allLive._sum.totalPaise ?? 0;
      res.json({
        success: true,
        data: {
          customers, merchants, activeShops, pendingShops,
          totalOrders: allLive._count._all,
          gmv: paiseToRupees(gmvPaise),
          averageOrderValue: allLive._count._all ? paiseToRupees(Math.round(gmvPaise / allLive._count._all)) : 0,
          deliveredOrders: delivered._count._all,
          deliveredRevenue: paiseToRupees(delivered._sum.totalPaise ?? 0),
          platformFees: paiseToRupees(delivered._sum.platformFeePaise ?? 0),
          feeRate: platformFeeRate(),
          todayOrders: today.orders,
          todayGmv: today.revenue,
          last7Days,
          topShops: topShopRows.map((r) => {
            const shop = shops.find((x) => x.id === r.shopId);
            return { id: r.shopId, name: shop?.name ?? 'Shop', rating: shop?.rating ?? 0, orders: r._count._all, revenue: paiseToRupees(r._sum.totalPaise ?? 0) };
          }),
          lowStock: lowStock.map((r) => ({ listingId: r.listingId, productName: r.productName, shopName: r.shopName, available: Number(r.available) })),
          topProducts: topProductRows.map((r) => ({
            productId: r.productId, name: r.productName, brand: r.brand || '',
            units: r._sum.quantity ?? 0, revenue: paiseToRupees(r._sum.lineTotalPaise ?? 0),
          })),
        },
      });
    } catch (error) { next(error); }
  }

  /** List users (admin) */
  async listUsers(req: Request, res: Response, next: NextFunction) {
    try {
      const { role, status } = req.query;
      const { page, limit, skip } = parsePagination(req.query.page as string, req.query.limit as string);
      const where: Record<string, unknown> = { deletedAt: null };
      if (role === 'suspended') { where.status = 'suspended'; }
      else if (typeof role === 'string' && role) { where.roles = { some: { role: role.toUpperCase() } }; }
      if (typeof status === 'string' && status) where.status = status;
      const [users, total] = await Promise.all([
        prisma.user.findMany({ where, skip, take: limit, include: USER_INCLUDE, orderBy: { createdAt: 'desc' } }),
        prisma.user.count({ where }),
      ]);
      res.json({ success: true, data: users.map(toFrontendUser), meta: paginationMeta(total, page, limit) });
    } catch (error) { next(error); }
  }

  /** Get user by ID */
  async getUserById(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await prisma.user.findFirst({
        where: { id: req.params.id as string, deletedAt: null },
        include: { ...USER_INCLUDE, addresses: true },
      });
      if (!user) throw new AppError('RESOURCE_NOT_FOUND', 'User not found');
      res.json({
        success: true,
        data: { ...toFrontendUser(user), addresses: user.addresses.map(a => ({ id: a.id, label: a.label, line1: a.line1, city: a.city, pincode: a.pincode })) },
      });
    } catch (error) { next(error); }
  }

  /** Approve a pending, rejected or suspended shop. */
  async approveShop(req: Request, res: Response, next: NextFunction) {
    try {
      await changeShopApproval(req, req.params.id as string, 'APPROVED', ['PENDING', 'SUSPENDED'], req.body.reason);
      res.json({ success: true, data: true });
    } catch (error) { next(error); }
  }

  /** Mark one uploaded document as verified. */
  async verifyDocument(req: Request, res: Response, next: NextFunction) {
    try {
      await reviewDocument(req, req.params.id as string, 'verified');
      res.json({ success: true, data: true });
    } catch (error) { next(error); }
  }

  /** Reject one document with a reason the merchant sees; they must upload a new one. */
  async rejectDocument(req: Request, res: Response, next: NextFunction) {
    try {
      await reviewDocument(req, req.params.id as string, 'rejected', req.body.reason);
      res.json({ success: true, data: true });
    } catch (error) { next(error); }
  }

  /** Reject a shop application (pending only). */
  async rejectShop(req: Request, res: Response, next: NextFunction) {
    try {
      await changeShopApproval(req, req.params.id as string, 'REJECTED', ['PENDING'], req.body.reason || 'Application rejected by the platform');
      res.json({ success: true, data: true });
    } catch (error) { next(error); }
  }

  /** Suspend an approved shop: it disappears from the storefront and can't take orders. */
  async suspendShop(req: Request, res: Response, next: NextFunction) {
    try {
      await changeShopApproval(req, req.params.id as string, 'SUSPENDED', ['APPROVED'], req.body.reason);
      res.json({ success: true, data: true });
    } catch (error) { next(error); }
  }

  /** All orders, newest first (paged). */
  async listOrders(req: Request, res: Response, next: NextFunction) {
    try {
      const { limit, page, status } = pageParams(req);
      const take = Math.min(Math.max(limit ?? 200, 1), 200);
      const orders = await prisma.order.findMany({
        where: status ? { status: status.toUpperCase() } : {},
        orderBy: { createdAt: 'desc' }, take, skip: (Math.max(page ?? 1, 1) - 1) * take,
        include: { _count: { select: { items: true } }, shop: { select: { id: true, name: true } }, customer: { select: { id: true, name: true } } },
      });
      res.json({
        success: true,
        data: orders.map((o) => ({
          id: o.id, orderNumber: o.orderNumber, customerId: o.customerId, shopId: o.shopId,
          status: toFrontendOrderStatus(o.status), paymentStatus: toFrontendPaymentStatus(o.paymentStatus),
          total: paiseToRupees(o.totalPaise), shopName: o.shop.name, customerName: o.customer.name,
          createdAt: o.createdAt.toISOString(), itemCount: o._count.items,
        })),
      });
    } catch (error) { next(error); }
  }
}

const SHOP_COPY: Record<string, { title: string; message: (name: string, reason?: string) => string }> = {
  APPROVED: { title: 'Shop approved', message: (n) => `${n} is approved and now visible to customers.` },
  REJECTED: { title: 'Shop application rejected', message: (n, r) => `${n} was not approved${r ? `: ${r}` : '.'}` },
  SUSPENDED: { title: 'Shop suspended', message: (n, r) => `${n} has been suspended${r ? `: ${r}` : '.'}` },
};

/**
 * One guarded state change for shop approval. Compare-and-set on the current status, audit log and merchant
 * notification all commit together; the merchant and other admins are told in real time afterwards.
 */
async function changeShopApproval(req: Request, shopId: string, to: 'APPROVED' | 'REJECTED' | 'SUSPENDED', allowedFrom: string[], reason?: string) {
  const actorId = req.user!.id;
  const shop = await prisma.shop.findUnique({ where: { id: shopId }, include: { merchant: { select: { userId: true } } } });
  if (!shop) throw new AppError('RESOURCE_NOT_FOUND', 'Shop not found');
  if (!allowedFrom.includes(shop.approvalStatus)) {
    throw new AppError('RESOURCE_CONFLICT', `A shop that is ${shop.approvalStatus.toLowerCase()} cannot be ${to.toLowerCase()}`);
  }

  // A shop may only sell once every required document has been verified (enforced whenever documents are required: always in production).
  if (to === 'APPROVED' && shopDocumentsRequired) {
    const docs = await prisma.shopDocument.findMany({ where: { shopId }, select: { documentType: true, reviewStatus: true, storageKey: true } });
    const unverified = REQUIRED_DOCUMENTS.filter((t) => !docs.some((d) => d.documentType === t && d.reviewStatus === 'verified'));
    if (unverified.length) throw new AppError('RESOURCE_CONFLICT', `Verify these documents before approving: ${unverified.join(', ')}`, { unverified });
  }

  const now = new Date();
  const data: Prisma.ShopUpdateManyMutationInput =
    to === 'APPROVED' ? { approvalStatus: to, operationalStatus: 'OPEN', approvedAt: now, approvedBy: actorId, rejectedAt: null, rejectedBy: null, rejectionReason: null }
    : to === 'REJECTED' ? { approvalStatus: to, operationalStatus: 'CLOSED', rejectedAt: now, rejectedBy: actorId, rejectionReason: reason ?? null }
    : { approvalStatus: to, operationalStatus: 'CLOSED', rejectionReason: reason ?? null };

  const notification = await prisma.$transaction(async (tx) => {
    const changed = await tx.shop.updateMany({ where: { id: shopId, approvalStatus: shop.approvalStatus }, data });
    if (changed.count !== 1) throw new AppError('RESOURCE_CONFLICT', 'Shop was updated by someone else, please refresh');
    await tx.auditLog.create({
      data: { actorId, action: `SHOP_${to}`, targetType: 'shop', targetId: shopId, ipAddress: req.ip?.slice(0, 45), metadata: { from: shop.approvalStatus, reason: reason ?? null } },
    });
    const copy = SHOP_COPY[to];
    return createNotification(tx, { recipientId: shop.merchant.userId, type: `SHOP_${to}`, title: copy.title, message: copy.message(shop.name, reason), relatedEntity: 'shop', relatedEntityId: shopId });
  });

  try {
    const payload = { shopId, status: toFrontendShopStatus(to, to === 'APPROVED' ? 'OPEN' : 'CLOSED') };
    emitToUser(shop.merchant.userId, 'SHOP_STATUS_UPDATED', payload);
    emitToAdmins('SHOP_STATUS_UPDATED', payload);
  } catch { /* best-effort */ }
  pushNotification(notification);
}

async function reviewDocument(req: Request, documentId: string, status: 'verified' | 'rejected', reason?: string) {
  const doc = await prisma.shopDocument.findUnique({
    where: { id: documentId },
    include: { shop: { select: { id: true, name: true, merchant: { select: { userId: true } } } } },
  });
  if (!doc) throw new AppError('RESOURCE_NOT_FOUND', 'Document not found');
  if (!doc.storageKey) throw new AppError('VALIDATION_ERROR', 'There is no uploaded file to review; ask the merchant to upload it');

  let restored = false;
  const notification = await prisma.$transaction(async (tx) => {
    // Guard on the exact upload being reviewed: if the merchant replaced it meanwhile, the review is refused.
    const changed = await tx.shopDocument.updateMany({
      where: { id: documentId, storageKey: doc.storageKey },
      data: { reviewStatus: status, reviewNotes: reason ?? null, reviewedBy: req.user!.id, reviewedAt: new Date() },
    });
    if (changed.count !== 1) throw new AppError('RESOURCE_CONFLICT', 'The document was replaced meanwhile, please refresh');
    await tx.auditLog.create({
      data: { actorId: req.user!.id, action: status === 'verified' ? 'SHOP_DOCUMENT_VERIFIED' : 'SHOP_DOCUMENT_REJECTED', targetType: 'shop', targetId: doc.shopId, ipAddress: req.ip?.slice(0, 45), metadata: { documentId, documentType: doc.documentType, reason: reason ?? null } },
    });
    if (status === 'rejected') {
      return createNotification(tx, { recipientId: doc.shop.merchant.userId, type: 'SHOP_DOCUMENT_REJECTED', title: 'Document needs attention', message: `Your ${doc.name} was not accepted: ${reason}. Please upload a new one.`, relatedEntity: 'shop', relatedEntityId: doc.shopId });
    }
    // A live shop that went offline only to re-verify a replaced document comes back once nothing is left to check.
    const shop = await tx.shop.findUniqueOrThrow({ where: { id: doc.shopId }, select: { approvalStatus: true, rejectionReason: true } });
    if (shop.approvalStatus === 'PENDING' && shop.rejectionReason === REVERIFY_REASON) {
      const outstanding = await tx.shopDocument.count({ where: { shopId: doc.shopId, storageKey: { not: null }, reviewStatus: { not: 'verified' } } });
      if (outstanding === 0) {
        await tx.shop.update({ where: { id: doc.shopId }, data: { approvalStatus: 'APPROVED', rejectionReason: null, approvedAt: new Date(), approvedBy: req.user!.id } });
        await tx.auditLog.create({ data: { actorId: req.user!.id, action: 'SHOP_BACK_ONLINE_AFTER_REVERIFICATION', targetType: 'shop', targetId: doc.shopId } });
        restored = true;
        return createNotification(tx, { recipientId: doc.shop.merchant.userId, type: 'SHOP_APPROVED', title: 'Your shop is back online', message: `Your new ${doc.name} was verified. ${doc.shop.name} is visible to customers again.`, relatedEntity: 'shop', relatedEntityId: doc.shopId });
      }
    }
    return null;
  });
  if (notification) pushNotification(notification);
  if (restored) {
    try {
      emitToUser(doc.shop.merchant.userId, 'SHOP_STATUS_UPDATED', { shopId: doc.shopId, status: 'active' });
      emitToAdmins('SHOP_STATUS_UPDATED', { shopId: doc.shopId, status: 'active' });
    } catch { /* best-effort */ }
  }
}

export const adminController = new AdminController();
