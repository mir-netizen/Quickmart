import { Router } from 'express';
import { z } from 'zod';
import { reviewController } from './review.controller.js';
import { authenticate, authorize } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';

const createReviewSchema = z.object({
  orderId: z.string().min(1).max(36),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional(),
});

const router = Router();

router.get('/shop/:shopId', (req, res, next) => reviewController.listByShop(req, res, next));
router.post('/', authenticate, authorize('CUSTOMER'), validate(createReviewSchema), (req, res, next) => reviewController.create(req, res, next));

export { router as reviewRoutes };
