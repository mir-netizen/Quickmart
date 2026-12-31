import type { Request, Response, NextFunction } from 'express';
import { features } from '../config/env.js';
import { AppError } from '../shared/errors/index.js';

type Feature = 'otp' | 'uploads';

const MESSAGES: Record<Feature, string> = {
  otp: 'Codes by SMS are not available in this pilot. Sign in with your password.',
  uploads: 'File uploads are not available in this pilot.',
};

/** Refuse a route when its feature is switched off for this deployment (the feedback pilot). */
export function requireFeature(feature: Feature) {
  return (_req: Request, _res: Response, next: NextFunction): void => {
    if (!features[feature]) return next(new AppError('FORBIDDEN', MESSAGES[feature], { feature }));
    next();
  };
}
