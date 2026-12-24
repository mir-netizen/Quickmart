import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../shared/errors/index.js';
import { parseTtlToSeconds } from '../shared/utils/index.js';
import type { TokenVerifier, VerifiedIdentity } from './token-verifier.js';

/**
 * Locally issued access tokens (temporary, until Amazon Cognito is available).
 *
 * The token carries NO roles and NO status. It only says "this is user X". Roles, suspension and shop
 * ownership are read from the database on every request, so a role change or suspension takes effect
 * immediately instead of when the token expires.
 */
const ALGORITHM = 'HS256' as const;

export function signLocalAccessToken(userId: string): string {
  return jwt.sign({ typ: 'access' }, env.JWT_SECRET, {
    algorithm: ALGORITHM,
    subject: userId,
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    expiresIn: parseTtlToSeconds(env.JWT_ACCESS_TTL),
  });
}

export class LocalJwtVerifier implements TokenVerifier {
  async verify(token: string): Promise<VerifiedIdentity> {
    try {
      const claims = jwt.verify(token, env.JWT_SECRET, {
        algorithms: [ALGORITHM],
        issuer: env.JWT_ISSUER,
        audience: env.JWT_AUDIENCE,
      }) as jwt.JwtPayload;

      if (claims.typ !== 'access' || typeof claims.sub !== 'string' || !claims.sub) {
        throw new AppError('UNAUTHENTICATED', 'Invalid token');
      }
      return { provider: 'local', subject: claims.sub, expiresAt: claims.exp };
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError('UNAUTHENTICATED', 'Invalid or expired token');
    }
  }
}

/** The active verifier. Swap this one line for the Cognito verifier when it exists. */
export const tokenVerifier: TokenVerifier = new LocalJwtVerifier();
