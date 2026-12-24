import { Router } from 'express';
import { catalogController } from './catalog.controller.js';
import { authenticate, authorize } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { createProductSchema, updateProductSchema } from './catalog.validation.js';
import { merchantProductService } from './merchant-product.service.js';
import { sendFile } from '../../middleware/upload.middleware.js';

const router = Router();

router.get('/popular', (req, res, next) => catalogController.popular(req, res, next));
router.get('/', (req, res, next) => catalogController.list(req, res, next));
// Public product photo (uploaded by the shop that owns the product)
router.get('/:id/image', async (req, res, next) => {
  try {
    const img = await merchantProductService.readPhoto(req.params.id as string);
    sendFile(res, img.data, img.contentType, 'product', { cacheable: true, crossOrigin: true });
  } catch (error) { next(error); }
});
router.get('/:id', (req, res, next) => catalogController.getById(req, res, next));
router.post('/', authenticate, authorize('ADMIN'), validate(createProductSchema), (req, res, next) => catalogController.create(req, res, next));
router.patch('/:id', authenticate, authorize('ADMIN'), validate(updateProductSchema), (req, res, next) => catalogController.update(req, res, next));

export { router as catalogRoutes };
