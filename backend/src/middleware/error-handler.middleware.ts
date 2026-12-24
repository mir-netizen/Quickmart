import type { Request, Response, NextFunction } from 'express';
import { Prisma } from '@prisma/client';
import { AppError } from '../shared/errors/index.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

/** Translate database/driver/parser errors into safe, accurate API errors. Returns null for unknown errors. */
function toAppError(err: unknown): AppError | null {
  if (err instanceof AppError) return err;

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case 'P2002': return new AppError('RESOURCE_CONFLICT', 'This record already exists');
      case 'P2025': return new AppError('RESOURCE_NOT_FOUND', 'Record not found');
      case 'P2003': return new AppError('VALIDATION_ERROR', 'A referenced record does not exist or is still in use');
      case 'P2000': return new AppError('VALIDATION_ERROR', 'A value is too long');
      case 'P2034': return new AppError('RESOURCE_CONFLICT', 'The request conflicted with another one, please retry');
      default: return null;
    }
  }
  if (err instanceof Prisma.PrismaClientValidationError) return new AppError('VALIDATION_ERROR', 'Invalid request data');

  // Express body-parser errors
  const e = err as { type?: string; status?: number } | undefined;
  if (e?.type === 'entity.parse.failed') return new AppError('VALIDATION_ERROR', 'Malformed JSON body');
  if (e?.type === 'entity.too.large') return new AppError('VALIDATION_ERROR', 'Request body too large');

  // CORS rejection from our origin check
  if (err instanceof Error && err.message.startsWith('Origin ') && err.message.endsWith('not allowed by CORS')) {
    return new AppError('FORBIDDEN', 'Origin not allowed');
  }
  return null;
}

/** Global error handler. Must be the LAST middleware registered. */
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const known = toAppError(err);

  if (known) {
    if (known.statusCode >= 500) logger.error({ err, requestId: req.requestId }, known.message);
    res.status(known.statusCode).json({
      success: false,
      error: { code: known.code, message: known.message, details: known.details },
      requestId: req.requestId,
    });
    return;
  }

  logger.error({ err, requestId: req.requestId, path: req.originalUrl.split('?')[0] }, 'Unhandled error');
  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      // Internal messages are never shown outside development.
      message: env.NODE_ENV === 'development' && err instanceof Error ? err.message : 'An internal error occurred',
    },
    requestId: req.requestId,
  });
}
