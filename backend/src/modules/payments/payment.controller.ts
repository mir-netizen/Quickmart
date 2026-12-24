import type { Request, Response, NextFunction } from 'express';
import { paymentService } from './payment.service.js';
import { refundService } from './refund.service.js';

type Handler = (req: Request) => Promise<unknown>;
const handle = (fn: Handler, status = 200) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.status(status).json({ success: true, data: await fn(req) });
  } catch (error) { next(error); }
};

const orderId = (req: Request) => req.params.id as string;

export const paymentController = {
  // Payments list (admin: all, merchant: own shop)
  list: handle((req) => paymentService.list(req.user!)),

  // Per-order payment (routes under /orders/:id/payment)
  view: handle((req) => paymentService.view(req.user!, orderId(req))),
  submit: handle((req) => paymentService.submit(req.user!.id, orderId(req), req.body.utr)),
  confirm: handle((req) => paymentService.confirm(req.user!, orderId(req), req.body.note)),
  reject: handle((req) => paymentService.reject(req.user!, orderId(req), req.body.reason)),
  receipt: handle((req) => paymentService.receipt(req.user!, orderId(req))),

  // Refunds
  listRefunds: handle((req) => refundService.list(req.user!)),
  createRefund: handle((req) => refundService.adminCreate(req.user!, req.body.orderId, req.body.amount, req.body.reason), 201),
  decideRefund: handle((req) => refundService.decide(req.user!, req.params.id as string, req.body.decision, req.body.note)),
  processRefund: handle((req) => refundService.markProcessed(req.user!, req.params.id as string, req.body.refundRef)),
};
