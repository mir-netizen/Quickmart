import { Router } from 'express';
import { z } from 'zod';
import { reviewController } from './review.controller.js';
import { prisma } from '../../config/database.js';
import { authenticate, authorize } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';

const createReviewSchema = z.object({
  orderId: z.string().min(1).max(36),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional(),
});

const router = Router();

router.get('/shop/:shopId', (req, res, next) => reviewController.listByShop(req, res, next));
// The caller's own review of one of their orders (null if not reviewed yet).
router.get('/order/:orderId', authenticate, authorize('CUSTOMER'), async (req, res, next) => {
  try {
    const review = await prisma.review.findFirst({ where: { orderId: req.params.orderId as string, customerId: req.user!.id } });
    res.json({ success: true, data: review ? { id: review.id, rating: review.rating, comment: review.comment || '', createdAt: review.createdAt.toISOString() } : null });
  } catch (error) { next(error); }
});
router.post('/', authenticate, authorize('CUSTOMER'), validate(createReviewSchema), (req, res, next) => reviewController.create(req, res, next));

export { router as reviewRoutes };
