/**
 * The authenticated caller, as seen by ALL business code.
 *
 * Controllers and services never look at raw tokens or token claims. They only receive a Principal,
 * which is always built from our own database (roles, status, owned shops), never from the token.
 * That keeps authorization identical whether tokens come from our local issuer today or Amazon
 * Cognito later: only the TokenVerifier changes.
 */
export type Role = 'CUSTOMER' | 'MERCHANT' | 'ADMIN';

export interface Principal {
  /** Our own users.id. Every foreign key in the system points at this, never at a provider id. */
  id: string;
  roles: Role[];
  status: string;
  /** Every shop this user owns (empty for non-merchants). Merchants may own several in future. */
  shopIds: string[];
  /** The user's primary (oldest) shop, for single-shop UIs. Use getActiveShopId() in handlers. */
  shopId: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: Principal;
    }
  }
}

const ROLE_PRIORITY: Role[] = ['ADMIN', 'MERCHANT', 'CUSTOMER'];

/** The single role the frontend should treat the user as (highest privilege wins). */
export function primaryRole(roles: string[]): Role {
  return ROLE_PRIORITY.find((r) => roles.includes(r)) ?? 'CUSTOMER';
}
