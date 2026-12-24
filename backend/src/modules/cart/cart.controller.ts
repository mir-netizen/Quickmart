import { Request, Response, NextFunction } from 'express';
import { cartService } from './cart.service.js';

type Handler = (req: Request) => Promise<unknown>;
const handle = (fn: Handler) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.json({ success: true, data: await fn(req) });
  } catch (error) { next(error); }
};

export const cartController = {
  get: handle((req) => cartService.view(req.user!.id)),
  addItem: handle((req) => cartService.addItem(req.user!.id, req.body.listingId, req.body.quantity)),
  replaceAndAdd: handle((req) => cartService.addItem(req.user!.id, req.body.listingId, req.body.quantity, { replace: true })),
  setQuantity: handle((req) => cartService.setQuantity(req.user!.id, req.params.listingId as string, req.body.quantity)),
  applyCoupon: handle((req) => cartService.applyCoupon(req.user!.id, req.body.code)),
  removeCoupon: handle((req) => cartService.removeCoupon(req.user!.id)),
  clear: handle((req) => cartService.clear(req.user!.id)),
};
