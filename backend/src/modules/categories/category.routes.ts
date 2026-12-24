import { Router } from 'express';
import { categoryController } from './category.controller.js';
import { authenticate, authorize } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { createCategorySchema } from '../catalog/catalog.validation.js';

const router = Router();

router.get('/', (req, res, next) => categoryController.list(req, res, next));
router.get('/:id', (req, res, next) => categoryController.getById(req, res, next));
router.post('/', authenticate, authorize('ADMIN'), validate(createCategorySchema), (req, res, next) => categoryController.create(req, res, next));

export { router as categoryRoutes };
