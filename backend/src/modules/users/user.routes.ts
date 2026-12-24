import { Router } from 'express';
import { userController } from './user.controller.js';
import { authenticate, authorize } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { updateProfileSchema } from './user.validation.js';

const router = Router();

router.get('/', authenticate, authorize('ADMIN'), (req, res, next) => userController.list(req, res, next));
router.get('/:id', authenticate, (req, res, next) => userController.getById(req, res, next));
router.patch('/:id', authenticate, validate(updateProfileSchema), (req, res, next) => userController.update(req, res, next));

export { router as userRoutes };
