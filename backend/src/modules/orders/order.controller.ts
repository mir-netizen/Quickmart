import { Request, Response, NextFunction } from 'express';
import { orderService } from './order.service.js';
import { customerOrderScope, orderVisibilityScope } from '../../auth/policies.js';
import { AppError } from '../../shared/errors/index.js';
import { idempotencyKeySchema } from './order.validation.js';

function pageParams(req: Request) {
  const limit = Number(req.query.limit) || undefined;
  const page = Number(req.query.page) || undefined;
  const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
  return { limit, page, status };
}

export class OrderController {
  /** 201 for a new order; 200 with the original order when the idempotency key was already used. */
  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const rawKey = req.headers['x-idempotency-key'];
      let idempotencyKey: string | undefined;
      if (rawKey !== undefined) {
        const parsed = idempotencyKeySchema.safeParse(rawKey);
        if (!parsed.success) throw new AppError('VALIDATION_ERROR', 'Invalid X-Idempotency-Key header');
        idempotencyKey = parsed.data;
      }
      const { paymentMethod, addressId, notes } = req.body;
      const { order, replayed } = await orderService.create(req.user!.id, { paymentMethod, addressId, notes, idempotencyKey }, req.user!.shopIds);
      res.status(replayed ? 200 : 201).json({ success: true, data: order });
    } catch (error) { next(error); }
  }

  /** The caller's own orders as a customer. (Shop orders: /merchant/orders. Platform-wide: /admin/orders.) */
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      res.json({ success: true, data: await orderService.list(customerOrderScope(req.user!), pageParams(req)) });
    } catch (error) { next(error); }
  }

  /** One order the caller is a party to (the customer, the owning shop, or an admin). Otherwise 404. */
  async getById(req: Request, res: Response, next: NextFunction) {
    try {
      res.json({ success: true, data: await orderService.getById(req.params.id as string, orderVisibilityScope(req.user!)) });
    } catch (error) { next(error); }
  }

  /** Customer cancels their own order (only before the shop starts preparing it). */
  async cancel(req: Request, res: Response, next: NextFunction) {
    try {
      res.json({ success: true, data: await orderService.cancelByCustomer(req.params.id as string, req.user!.id, req.body.reason) });
    } catch (error) { next(error); }
  }
}

export const orderController = new OrderController();
export { pageParams };
