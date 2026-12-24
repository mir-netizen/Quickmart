import { Router } from 'express';
import { inventoryController } from './inventory.controller.js';
import { authenticate, authorize } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { updateStockSchema } from './inventory.validation.js';

const router = Router();

// GET /api/v1/inventory?shopId=xxx
router.get('/', authenticate, authorize('MERCHANT', 'ADMIN'), (req, res, next) => inventoryController.list(req, res, next));
// PATCH /api/v1/inventory/:listingId
router.patch('/:listingId', authenticate, authorize('MERCHANT', 'ADMIN'), validate(updateStockSchema), (req, res, next) => inventoryController.update(req, res, next));

export { router as inventoryRoutes };
