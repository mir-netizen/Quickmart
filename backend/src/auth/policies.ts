import type { Request } from 'express';
import type { Prisma } from '@prisma/client';
import { AppError } from '../shared/errors/index.js';
import type { Principal, Role } from './principal.js';

/**
 * Central authorization policies.
 *
 * Rules for the whole codebase:
 *  1. Routes declare which ROLES may call them (authorize()).
 *  2. Handlers then enforce OWNERSHIP only through the helpers below, or by building queries from the
 *     scopes below. Never by ad-hoc `if (roles.includes(...))` checks in controllers.
 *  3. Resources the caller has no relationship to answer 404, not 403, so ids can't be probed.
 */

export function hasRole(principal: Principal, ...roles: Role[]): boolean {
  return roles.some((r) => principal.roles.includes(r));
}

export function isAdmin(principal: Principal | undefined): boolean {
  return !!principal && principal.roles.includes('ADMIN');
}

export function ownsShop(principal: Principal, shopId: string): boolean {
  return principal.shopIds.includes(shopId);
}

/** Admins may act on any shop; a merchant only on shops they own. Anyone else is refused. */
export function assertShopAccess(principal: Principal, shopId: string): void {
  if (isAdmin(principal) || ownsShop(principal, shopId)) return;
  throw new AppError('FORBIDDEN', 'You do not have access to this shop');
}

/**
 * The shop a merchant request acts on. Merchants own one shop today; when they own several the client
 * selects one with the `X-Shop-Id` header, which is accepted ONLY if the caller owns it.
 */
export function getActiveShopId(req: Request): string {
  const principal = req.user;
  if (!principal) throw new AppError('UNAUTHENTICATED', 'Authentication required');

  const requested = req.headers['x-shop-id'];
  if (typeof requested === 'string' && requested) {
    if (!ownsShop(principal, requested)) throw new AppError('FORBIDDEN', 'You do not have access to this shop');
    return requested;
  }
  if (!principal.shopId) throw new AppError('RESOURCE_NOT_FOUND', 'No shop is registered for this account');
  return principal.shopId;
}

// ─── Query scopes: merge into a Prisma `where` so foreign rows are never even fetched ──────────

/** Orders the caller placed as a customer. */
export function customerOrderScope(principal: Principal): Prisma.OrderWhereInput {
  return { customerId: principal.id };
}

/** Orders belonging to one shop the caller operates. */
export function shopOrderScope(shopId: string): Prisma.OrderWhereInput {
  return { shopId };
}

/** Any order the caller is a party to: admin = all, otherwise as customer or as owner of the shop. */
export function orderVisibilityScope(principal: Principal): Prisma.OrderWhereInput {
  if (isAdmin(principal)) return {};
  return { OR: [{ customerId: principal.id }, { shopId: { in: principal.shopIds } }] };
}

/** Shops the caller may see: everything for admins; approved shops plus their own for everyone else. */
export function shopVisibilityScope(principal?: Principal): Prisma.ShopWhereInput {
  if (principal && isAdmin(principal)) return {};
  const own = principal?.shopIds ?? [];
  return own.length ? { OR: [{ approvalStatus: 'APPROVED' }, { id: { in: own } }] } : { approvalStatus: 'APPROVED' };
}

/** Whether the caller sees internal stock numbers for this shop's listings. */
export function canSeeShopInternals(principal: Principal | undefined, shopId: string): boolean {
  return !!principal && (isAdmin(principal) || ownsShop(principal, shopId));
}
