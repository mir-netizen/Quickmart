import { Router } from 'express';
import { shopController } from './shop.controller.js';
import { authenticate, optionalAuth, authorize } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { updateShopSchema } from './shop.validation.js';
import { shopSetupService } from './shop-setup.service.js';
import { sendFile } from '../../middleware/upload.middleware.js';

const router = Router();

// Files. Documents are private (owner + admins); the UPI QR is public once the shop is approved.
router.get('/documents/:docId/file', authenticate, async (req, res, next) => {
  try {
    const f = await shopSetupService.readDocument(req.user!, req.params.docId as string);
    sendFile(res, f.data, f.contentType, f.filename);
  } catch (error) { next(error); }
});
router.get('/:id/payment-qr', optionalAuth, async (req, res, next) => {
  try {
    const f = await shopSetupService.readQr(req.user, req.params.id as string);
    sendFile(res, f.data, f.contentType, f.filename, { cacheable: true });
  } catch (error) { next(error); }
});

router.get('/', optionalAuth, (req, res, next) => shopController.list(req, res, next));
router.get('/my-shop', authenticate, authorize('MERCHANT'), (req, res, next) => shopController.getMyShop(req, res, next));
router.get('/:id', optionalAuth, (req, res, next) => shopController.getById(req, res, next));
router.patch('/:id', authenticate, authorize('MERCHANT', 'ADMIN'), validate(updateShopSchema), (req, res, next) => shopController.update(req, res, next));

export { router as shopRoutes };
