import { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { singleFile } from '../../middleware/upload.middleware.js';
import { getActiveShopId } from '../../auth/policies.js';
import { AppError } from '../../shared/errors/index.js';
import { shopSetupService, REQUIRED_DOCUMENTS, OPTIONAL_DOCUMENTS, type DocumentType } from './shop-setup.service.js';

import { shopPhone, pincode, hhmm } from './shop-fields.js';

const createShopSchema = z.object({
  name: z.string().trim().min(2, 'Enter the shop name').max(200),
  description: z.string().trim().max(2000, 'Keep the description under 2000 characters').optional(),
  phone: shopPhone,
  address: z.string().trim().min(5, 'Enter the full street address').max(500),
  city: z.string().trim().min(2, 'Enter the city').max(100),
  state: z.string().trim().max(100).optional(),
  pincode,
  deliveryRadiusKm: z.number({ invalid_type_error: 'Enter the delivery radius in km' }).min(1, 'At least 1 km').max(25, 'At most 25 km').default(4),
  hours: z.object({ open: hhmm, close: hhmm }).default({ open: '07:00', close: '22:00' }),
});

const paymentSettingsSchema = z.object({
  // A UPI ID (VPA) looks like name@bank
  upiId: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{2,256}@[a-z][a-z0-9]{1,63}$/, 'Enter a valid UPI ID, e.g. yourshop@okaxis'),
  displayName: z.string().trim().max(200).optional(),
});

const DOC_TYPES: string[] = [...REQUIRED_DOCUMENTS, ...OPTIONAL_DOCUMENTS];

type Handler = (req: Request) => Promise<unknown>;
const handle = (fn: Handler, status = 200) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.status(status).json({ success: true, data: await fn(req) });
  } catch (error) { next(error); }
};

const router = Router();
const merchant = [authenticate, authorize('MERCHANT')];

// Mounted at /api/v1/merchant/shop: onboarding for the caller's own shop.
router.get('/setup', ...merchant, handle((req) => shopSetupService.status(req.user!)));
router.post('/', ...merchant, validate(createShopSchema), handle((req) => shopSetupService.createShop(req.user!, req.body), 201));

router.put('/documents/:type', ...merchant, singleFile, handle((req) => {
  const type = String(req.params.type).toUpperCase();
  if (!DOC_TYPES.includes(type)) throw new AppError('VALIDATION_ERROR', `Document type must be one of ${DOC_TYPES.join(', ')}`);
  return shopSetupService.uploadDocument(req.user!, getActiveShopId(req), type as DocumentType, req.file!);
}));
router.post('/submit', ...merchant, handle((req) => shopSetupService.submitForReview(req.user!, getActiveShopId(req))));

router.put('/payment-settings', ...merchant, validate(paymentSettingsSchema), handle((req) => shopSetupService.savePaymentSettings(req.user!, getActiveShopId(req), req.body)));
router.put('/payment-settings/qr', ...merchant, singleFile, handle((req) => shopSetupService.uploadQr(req.user!, getActiveShopId(req), req.file!)));
router.delete('/payment-settings/qr', ...merchant, handle((req) => shopSetupService.removeQr(req.user!, getActiveShopId(req))));

export { router as shopSetupRoutes };
