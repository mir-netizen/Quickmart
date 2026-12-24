import type { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';

declare global {
  namespace Express {
    interface Request {
      requestId: string;
    }
  }
}

// Accept a client/proxy supplied id only if it is a short, harmless token (prevents log injection).
const SAFE_ID = /^[A-Za-z0-9._-]{8,64}$/;

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const supplied = req.headers['x-request-id'];
  req.requestId = typeof supplied === 'string' && SAFE_ID.test(supplied) ? supplied : uuidv4();
  res.setHeader('X-Request-ID', req.requestId);
  next();
}
