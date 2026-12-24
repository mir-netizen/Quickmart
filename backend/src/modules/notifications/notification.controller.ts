import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/database.js';

export class NotificationController {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const notifications = await prisma.notification.findMany({
        where: { recipientId: req.user!.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });
      res.json({
        success: true,
        data: notifications.map(n => ({
          id: n.id, type: n.type, title: n.title, message: n.message,
          relatedEntity: n.relatedEntity, relatedEntityId: n.relatedEntityId,
          read: !!n.readAt, createdAt: n.createdAt.toISOString(),
        })),
      });
    } catch (error) { next(error); }
  }

  async markRead(req: Request, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string;
      await prisma.notification.updateMany({
        where: { id, recipientId: req.user!.id },
        data: { readAt: new Date() },
      });
      res.json({ success: true, data: true });
    } catch (error) { next(error); }
  }

  async markAllRead(req: Request, res: Response, next: NextFunction) {
    try {
      await prisma.notification.updateMany({
        where: { recipientId: req.user!.id, readAt: null },
        data: { readAt: new Date() },
      });
      res.json({ success: true, data: true });
    } catch (error) { next(error); }
  }
}

export const notificationController = new NotificationController();
