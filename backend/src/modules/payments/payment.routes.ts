import { Router } from 'express';
import { paymentController } from './payment.controller.js';
import { authenticate, authorize } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { decideRefundSchema, processRefundSchema, createRefundSchema } from './payment.validation.js';

const router = Router();

router.get('/', authenticate, authorize('ADMIN', 'MERCHANT'), paymentController.list);

// Refunds: admins see and decide all; merchants see their shop's and record the money sent back.
router.get('/refunds', authenticate, authorize('ADMIN', 'MERCHANT'), paymentController.listRefunds);
router.post('/refunds', authenticate, authorize('ADMIN'), validate(createRefundSchema), paymentController.createRefund);
router.patch('/refunds/:id', authenticate, authorize('ADMIN'), validate(decideRefundSchema), paymentController.decideRefund);
router.post('/refunds/:id/process', authenticate, authorize('ADMIN', 'MERCHANT'), validate(processRefundSchema), paymentController.processRefund);

export { router as paymentRoutes };
