import { Router } from 'express';
import { merchantOrderController } from './merchant-order.controller.js';
import { authenticate, authorize } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { advanceOrderSchema, rejectOrderSchema } from './order.validation.js';

const router = Router();
const merchantOnly = [authenticate, authorize('MERCHANT')];

router.get('/dashboard', ...merchantOnly, (req, res, next) => merchantOrderController.dashboard(req, res, next));
router.get('/earnings', ...merchantOnly, (req, res, next) => merchantOrderController.earnings(req, res, next));
router.get('/', ...merchantOnly, (req, res, next) => merchantOrderController.list(req, res, next));
router.get('/:id', ...merchantOnly, (req, res, next) => merchantOrderController.getById(req, res, next));
router.patch('/:id/status', ...merchantOnly, validate(advanceOrderSchema), (req, res, next) => merchantOrderController.advanceStatus(req, res, next));
router.post('/:id/reject', ...merchantOnly, validate(rejectOrderSchema), (req, res, next) => merchantOrderController.reject(req, res, next));

export { router as merchantOrderRoutes };
