import { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { singleFile } from '../../middleware/upload.middleware.js';
import { getActiveShopId } from '../../auth/policies.js';
import { merchantProductService } from './merchant-product.service.js';

const rupees = z.number({ invalid_type_error: 'Enter the price' }).positive('Price must be more than 0').max(1_000_000)
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'At most 2 decimal places');

const createSchema = z.object({
  name: z.string().trim().min(2, 'Enter the product name').max(200),
  brand: z.string().trim().min(1, 'Enter the brand').max(100),
  categoryId: z.string().min(1, 'Choose a category').max(36),
  size: z.object({
    value: z.number({ invalid_type_error: 'Enter a number' }).positive('Must be more than 0').max(100_000),
    unit: z.enum(['g', 'kg', 'ml', 'L', 'pcs']),
  }).optional(),
  quantity: z.number({ invalid_type_error: 'Enter the quantity in stock' }).int('Whole numbers only').min(0).max(1_000_000),
  price: rupees,
  description: z.string().trim().max(2000).optional(),
});

const updateSchema = z.object({
  name: createSchema.shape.name,
  brand: createSchema.shape.brand,
  categoryId: createSchema.shape.categoryId,
  size: createSchema.shape.size.unwrap().nullable(),
  description: createSchema.shape.description,
}).partial().strict();

const handle = (fn: (req: Request) => Promise<unknown>, status = 200) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.status(status).json({ success: true, data: await fn(req) });
  } catch (error) { next(error); }
};

const router = Router();
const merchant = [authenticate, authorize('MERCHANT')];

// Mounted at /api/v1/merchant/products: products a shop creates for itself.
router.post('/', ...merchant, validate(createSchema), handle((req) => merchantProductService.create(req.user!, getActiveShopId(req), req.body), 201));
router.patch('/:id', ...merchant, validate(updateSchema), handle((req) => merchantProductService.update(req.user!, req.params.id as string, req.body)));
router.delete('/:id', ...merchant, handle((req) => merchantProductService.remove(req.user!, req.params.id as string)));
router.put('/:id/photo', ...merchant, singleFile, handle((req) => merchantProductService.uploadPhoto(req.user!, req.params.id as string, req.file!)));

export { router as merchantProductRoutes };
