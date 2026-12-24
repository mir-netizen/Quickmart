import { Router } from 'express';
import { cartController } from './cart.controller.js';
import { authenticate, authorize } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { addItemSchema, setQuantitySchema, couponSchema } from './cart.validation.js';

const router = Router();
const customer = [authenticate, authorize('CUSTOMER')];

router.get('/', ...customer, cartController.get);
router.post('/items', ...customer, validate(addItemSchema), cartController.addItem);
router.post('/replace-and-add', ...customer, validate(addItemSchema), cartController.replaceAndAdd);
router.patch('/items/:listingId', ...customer, validate(setQuantitySchema), cartController.setQuantity);
router.post('/coupon', ...customer, validate(couponSchema), cartController.applyCoupon);
router.delete('/coupon', ...customer, cartController.removeCoupon);
router.delete('/', ...customer, cartController.clear);

export { router as cartRoutes };
