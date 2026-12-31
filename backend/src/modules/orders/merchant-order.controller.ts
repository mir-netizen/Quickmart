import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/database.js';
import { orderService } from './order.service.js';
import { pageParams } from './order.controller.js';
import { getActiveShopId, shopOrderScope } from '../../auth/policies.js';
import { paiseToRupees } from '../../shared/constants/index.js';
import { platformFeeRate } from '../../shared/pricing.js';
import { dailySeries, istDayStart, liveTotalsSince } from '../../shared/metrics.js';

const ACTIVE_STATUSES = ['PLACED', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'PICKED_UP', 'OUT_FOR_DELIVERY'];

export class MerchantOrderController {
  /** Orders of the merchant's active shop (newest first, paged). */
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      res.json({ success: true, data: await orderService.list(shopOrderScope(getActiveShopId(req)), pageParams(req)) });
    } catch (error) { next(error); }
  }

  async getById(req: Request, res: Response, next: NextFunction) {
    try {
      res.json({ success: true, data: await orderService.getById(req.params.id as string, shopOrderScope(getActiveShopId(req))) });
    } catch (error) { next(error); }
  }

  async advanceStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await orderService.advanceStatus(req.params.id as string, req.body.status, req.user!.id, getActiveShopId(req));
      res.json({ success: true, data: result });
    } catch (error) { next(error); }
  }

  async reject(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await orderService.reject(req.params.id as string, req.body.reason || 'Rejected by the shop', req.user!.id, getActiveShopId(req));
      res.json({ success: true, data: result });
    } catch (error) { next(error); }
  }

  /** Dashboard: today's figures (IST), pending work, and the last 7 days. All real, all computed by the database. */
  async dashboard(req: Request, res: Response, next: NextFunction) {
    try {
      const shopId = getActiveShopId(req);
      const [today, pendingOrders, activeOrders, totalOrders, delivered, totalProducts, last7Days] = await Promise.all([
        liveTotalsSince(istDayStart(0), shopId),
        prisma.order.count({ where: { shopId, status: 'PLACED' } }),
        prisma.order.count({ where: { shopId, status: { in: ACTIVE_STATUSES } } }),
        prisma.order.count({ where: { shopId } }),
        prisma.order.aggregate({ where: { shopId, status: 'DELIVERED' }, _count: { _all: true }, _sum: { totalPaise: true, platformFeePaise: true } }),
        prisma.shopListing.count({ where: { shopId } }),
        dailySeries(7, { shopId }),
      ]);
      const lowStock = await prisma.$queryRaw<{ n: bigint }[]>`
        SELECT COUNT(*) AS n FROM "shop_listings" l JOIN "inventory" i ON i."listingId" = l."id"
         WHERE l."shopId" = ${shopId} AND l."status" <> 'disabled' AND i."physicalStock" - i."reservedStock" <= l."lowStockThreshold"`;
      const revenue = delivered._sum.totalPaise ?? 0;
      const fees = delivered._sum.platformFeePaise ?? 0;
      res.json({
        success: true,
        data: {
          todayOrders: today.orders, todayRevenue: today.revenue,
          pendingOrders, activeOrders, totalOrders, deliveredOrders: delivered._count._all,
          totalRevenue: paiseToRupees(revenue), merchantEarnings: paiseToRupees(revenue - fees),
          totalProducts, lowStockItems: Number(lowStock[0]?.n ?? 0), last7Days,
        },
      });
    } catch (error) { next(error); }
  }

  /**
   * Earnings: realised sales are DELIVERED orders. Net = delivered sales − platform fee − refunds actually sent.
   * Includes the last 7 days and the 50 most recent settlements.
   */
  async earnings(req: Request, res: Response, next: NextFunction) {
    try {
      const shopId = getActiveShopId(req);
      const [totals, refunds, last7Days, recent] = await Promise.all([
        prisma.order.aggregate({ where: { shopId, status: 'DELIVERED' }, _sum: { totalPaise: true, platformFeePaise: true } }),
        prisma.refund.aggregate({ where: { status: 'PROCESSED', order: { shopId } }, _sum: { amountPaise: true } }),
        dailySeries(7, { shopId, deliveredOnly: true }),
        prisma.order.findMany({
          where: { shopId, status: 'DELIVERED' }, orderBy: { createdAt: 'desc' }, take: 50,
          select: { id: true, orderNumber: true, createdAt: true, totalPaise: true, platformFeePaise: true, refunds: { where: { status: 'PROCESSED' }, select: { amountPaise: true } } },
        }),
      ]);
      const revenue = totals._sum.totalPaise ?? 0;
      const fees = totals._sum.platformFeePaise ?? 0;
      const refunded = refunds._sum.amountPaise ?? 0;
      res.json({
        success: true,
        data: {
          totalRevenue: paiseToRupees(revenue),
          platformFees: paiseToRupees(fees),
          refunds: paiseToRupees(refunded),
          netEarnings: paiseToRupees(revenue - fees - refunded),
          feeRate: platformFeeRate(),
          last7Days,
          settlements: recent.map((o) => {
            const refund = o.refunds.reduce((sum, r) => sum + r.amountPaise, 0);
            return {
              orderId: o.id, orderNumber: o.orderNumber, createdAt: o.createdAt.toISOString(),
              gross: paiseToRupees(o.totalPaise), fee: paiseToRupees(o.platformFeePaise), refund: paiseToRupees(refund),
              net: paiseToRupees(o.totalPaise - o.platformFeePaise - refund),
            };
          }),
        },
      });
    } catch (error) { next(error); }
  }
}

export const merchantOrderController = new MerchantOrderController();
