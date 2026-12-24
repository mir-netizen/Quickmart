import { Router } from 'express';
import { orderController } from './order.controller.js';
import { authenticate, authorize } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { createOrderSchema, cancelOrderSchema } from './order.validation.js';
import { paymentController } from '../payments/payment.controller.js';
import { submitPaymentSchema, confirmPaymentSchema, rejectPaymentSchema } from '../payments/payment.validation.js';

const router = Router();

router.post('/', authenticate, authorize('CUSTOMER'), validate(createOrderSchema), (req, res, next) => orderController.create(req, res, next));
router.get('/', authenticate, authorize('CUSTOMER'), (req, res, next) => orderController.list(req, res, next));
router.get('/:id', authenticate, (req, res, next) => orderController.getById(req, res, next));
router.post('/:id/cancel', authenticate, authorize('CUSTOMER'), validate(cancelOrderSchema), (req, res, next) => orderController.cancel(req, res, next));

// Payment of one order (any party to the order may view; each action checks the caller's role and ownership)
router.get('/:id/payment', authenticate, paymentController.view);
router.post('/:id/payment/submit', authenticate, authorize('CUSTOMER'), validate(submitPaymentSchema), paymentController.submit);
router.post('/:id/payment/confirm', authenticate, authorize('MERCHANT', 'ADMIN'), validate(confirmPaymentSchema), paymentController.confirm);
router.post('/:id/payment/reject', authenticate, authorize('MERCHANT', 'ADMIN'), validate(rejectPaymentSchema), paymentController.reject);
router.get('/:id/receipt', authenticate, paymentController.receipt);

export { router as orderRoutes };
