/**
 * Identity-provider boundary.
 *
 * A TokenVerifier turns a bearer token into a *verified identity* (who the provider says this is).
 * It never decides what that identity may do; that is the job of the PrincipalResolver + policies.
 *
 * Today:  LocalJwtVerifier  (tokens we issue ourselves, see local-jwt.ts)
 * Later:  CognitoJwtVerifier (verify RS256 signature against the user pool JWKS, check `iss`,
 *         `token_use === 'access'` and `client_id`, then return { provider: 'cognito', subject: sub }).
 * Nothing outside src/auth needs to change when that swap happens.
 */
export interface VerifiedIdentity {
  /** Which issuer vouched for the token; decides how `subject` maps to a user row. */
  provider: 'local' | 'cognito';
  /** Local: users.id. Cognito: the user's `sub`, stored in users.externalAuthId. */
  subject: string;
  /** Token expiry as epoch seconds, used to close long-lived WebSocket connections on time. */
  expiresAt?: number;
}

export interface TokenVerifier {
  /** Resolves with the identity, or throws AppError('UNAUTHENTICATED') for any invalid token. */
  verify(token: string): Promise<VerifiedIdentity>;
}
