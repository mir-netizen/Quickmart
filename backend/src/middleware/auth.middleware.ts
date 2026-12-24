import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../shared/errors/index.js';
import { authenticateToken } from '../auth/principal-resolver.js';
import type { Role } from '../auth/principal.js';

// `req.user` is declared as a Principal in src/auth/principal.ts.

/** Bearer tokens only. Cookies are intentionally not accepted, which removes the CSRF attack surface. */
function extractToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    return token || null;
  }
  return null;
}

/** Requires a valid token and an active account. Attaches the Principal to req.user. */
export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractToken(req);
    if (!token) throw new AppError('UNAUTHENTICATED', 'Authentication required');
    const { principal } = await authenticateToken(token);
    req.user = principal;
    next();
  } catch (error) {
    next(error);
  }
}

/** Attaches the Principal when a valid token is present; otherwise continues anonymously. */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractToken(req);
    if (token) {
      const { principal } = await authenticateToken(token);
      req.user = principal;
    }
  } catch {
    // Invalid, expired or suspended: treat as anonymous. Protected routes use authenticate() instead.
  }
  next();
}

/** Role gate. Must run after authenticate(). Ownership checks live in src/auth/policies.ts. */
export function authorize(...requiredRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('UNAUTHENTICATED', 'Authentication required'));
      return;
    }
    if (!requiredRoles.some((role) => req.user!.roles.includes(role))) {
      next(new AppError('FORBIDDEN', 'Insufficient permissions'));
      return;
    }
    next();
  };
}
