import { Request, Response, NextFunction } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { AppError } from '../../shared/errors/index.js';

export class ReviewController {
  async listByShop(req: Request, res: Response, next: NextFunction) {
    try {
      const shopId = req.params.shopId as string;
      const reviews = await prisma.review.findMany({
        where: { shopId, moderationStatus: 'approved', shop: { approvalStatus: 'APPROVED' } },
        include: { customer: { select: { id: true, name: true, avatarInitials: true } } },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      res.json({
        success: true,
        data: reviews.map((r) => ({
          id: r.id, shopId: r.shopId, customerId: r.customerId,
          rating: r.rating, comment: r.comment || '',
          customerName: r.customer.name, avatarInitials: r.customer.avatarInitials,
          createdAt: r.createdAt.toISOString(),
        })),
      });
    } catch (error) { next(error); }
  }

  /**
   * Only a customer who actually received an order can review it, once. The shop is taken from the order,
   * never from the request, so ratings can't be planted on other shops.
   */
  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const { orderId, rating, comment } = req.body as { orderId: string; rating: number; comment?: string };
      const order = await prisma.order.findFirst({ where: { id: orderId, customerId: req.user!.id }, select: { id: true, shopId: true, status: true } });
      if (!order) throw new AppError('RESOURCE_NOT_FOUND', 'Order not found');
      if (order.status !== 'DELIVERED') throw new AppError('VALIDATION_ERROR', 'You can review an order once it has been delivered');

      const review = await prisma.$transaction(async (tx) => {
        const created = await tx.review.create({
          data: { customerId: req.user!.id, shopId: order.shopId, orderId, rating, comment: comment || null, moderationStatus: 'approved' },
        });
        const agg = await tx.review.aggregate({
          where: { shopId: order.shopId, moderationStatus: 'approved' },
          _avg: { rating: true }, _count: { rating: true },
        });
        await tx.shop.update({
          where: { id: order.shopId },
          data: { rating: Math.round((agg._avg.rating || 0) * 10) / 10, reviewCount: agg._count.rating },
        });
        return created;
      }).catch((e) => {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new AppError('RESOURCE_CONFLICT', 'You have already reviewed this order');
        throw e;
      });

      res.status(201).json({ success: true, data: { id: review.id, rating: review.rating, comment: review.comment } });
    } catch (error) { next(error); }
  }
}

export const reviewController = new ReviewController();
