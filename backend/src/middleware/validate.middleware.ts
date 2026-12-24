import { Request, Response, NextFunction } from 'express';
import { ZodSchema, ZodError } from 'zod';
import { AppError } from '../shared/errors/index.js';

type ValidationTarget = 'body' | 'query' | 'params';

/**
 * Validates request data against a Zod schema.
 * Replaces the validated data on the request object (parsed/coerced values).
 */
export function validate(schema: ZodSchema, target: ValidationTarget = 'body') {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const data = schema.parse(req[target]);
      // Replace with parsed (coerced/transformed) data
      (req as unknown as Record<string, unknown>)[target] = data;
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const details: Record<string, string[]> = {};
        for (const issue of error.issues) {
          const path = issue.path.join('.') || '_root';
          if (!details[path]) details[path] = [];
          details[path].push(issue.message);
        }
        next(new AppError('VALIDATION_ERROR', 'Request validation failed', details));
      } else {
        next(error);
      }
    }
  };
}
