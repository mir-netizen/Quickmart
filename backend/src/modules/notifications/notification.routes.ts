import { Router } from 'express';
import { notificationController } from './notification.controller.js';
import { authenticate } from '../../middleware/auth.middleware.js';

const router = Router();

router.get('/', authenticate, (req, res, next) => notificationController.list(req, res, next));
router.patch('/:id/read', authenticate, (req, res, next) => notificationController.markRead(req, res, next));
router.post('/read-all', authenticate, (req, res, next) => notificationController.markAllRead(req, res, next));

export { router as notificationRoutes };
