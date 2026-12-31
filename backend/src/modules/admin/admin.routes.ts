import { Router } from 'express';
import { env, shopDocumentsRequired } from '../../config/env.js';
import { adminController } from './admin.controller.js';
import { authenticate, authorize } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { adminUpdateUser } from '../users/user.controller.js';
import { adminUpdateUserSchema } from '../users/user.validation.js';
import { shopDecisionSchema, shopSuspendSchema, documentRejectSchema } from './admin.validation.js';

const router = Router();

const adminOnly = [authenticate, authorize('ADMIN')];

// Current platform rules (read-only; changed in the server configuration).
router.get('/settings', ...adminOnly, (_req, res) => {
  res.json({
    success: true,
    data: {
      platformFeePercent: env.PLATFORM_FEE_BPS / 100,
      deliveryFee: env.DELIVERY_FEE_PAISE / 100,
      maxCartItemQuantity: env.MAX_CART_ITEM_QUANTITY,
      upiPaymentWindowMinutes: env.UPI_PAYMENT_WINDOW_MINUTES,
      enforceShopHours: env.ENFORCE_SHOP_HOURS,
      shopDocumentsRequired,
      lowStockThresholdDefault: 5,
    },
  });
});
router.get('/analytics', ...adminOnly, (req, res, next) => adminController.analytics(req, res, next));
router.get('/users', ...adminOnly, (req, res, next) => adminController.listUsers(req, res, next));
router.get('/users/:id', ...adminOnly, (req, res, next) => adminController.getUserById(req, res, next));
router.patch('/users/:id', ...adminOnly, validate(adminUpdateUserSchema), adminUpdateUser);
router.post('/shops/:id/approve', ...adminOnly, validate(shopDecisionSchema), (req, res, next) => adminController.approveShop(req, res, next));
router.post('/shops/:id/reject', ...adminOnly, validate(shopDecisionSchema), (req, res, next) => adminController.rejectShop(req, res, next));
router.post('/shops/:id/suspend', ...adminOnly, validate(shopSuspendSchema), (req, res, next) => adminController.suspendShop(req, res, next));
router.post('/shop-documents/:id/verify', ...adminOnly, (req, res, next) => adminController.verifyDocument(req, res, next));
router.post('/shop-documents/:id/reject', ...adminOnly, validate(documentRejectSchema), (req, res, next) => adminController.rejectDocument(req, res, next));
router.get('/orders', ...adminOnly, (req, res, next) => adminController.listOrders(req, res, next));

export { router as adminRoutes };
