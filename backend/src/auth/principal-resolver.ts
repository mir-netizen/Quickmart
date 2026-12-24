import { prisma } from '../config/database.js';
import { AppError } from '../shared/errors/index.js';
import type { Principal, Role } from './principal.js';
import { tokenVerifier } from './local-jwt.js';
import type { VerifiedIdentity } from './token-verifier.js';

/**
 * Builds the Principal for a verified identity from the database.
 * One indexed query; deliberately not cached so suspensions and role changes apply instantly.
 */
export async function resolvePrincipal(identity: VerifiedIdentity): Promise<Principal> {
  const user = await prisma.user.findFirst({
    where: {
      deletedAt: null,
      ...(identity.provider === 'local' ? { id: identity.subject } : { externalAuthId: identity.subject }),
    },
    select: {
      id: true,
      status: true,
      roles: { select: { role: true } },
      merchantProfile: { select: { shops: { select: { id: true }, orderBy: { createdAt: 'asc' } } } },
    },
  });

  if (!user) throw new AppError('UNAUTHENTICATED', 'Account not found');
  if (user.status !== 'active') throw new AppError('ACCOUNT_SUSPENDED', 'This account is suspended');

  const shopIds = user.merchantProfile?.shops.map((s) => s.id) ?? [];
  return {
    id: user.id,
    roles: user.roles.map((r) => r.role as Role),
    status: user.status,
    shopIds,
    shopId: shopIds[0] ?? null,
  };
}

/** Verify a raw bearer token and resolve the caller. Used by HTTP middleware and WebSocket handshake alike. */
export async function authenticateToken(token: string): Promise<{ principal: Principal; identity: VerifiedIdentity }> {
  const identity = await tokenVerifier.verify(token);
  const principal = await resolvePrincipal(identity);
  return { principal, identity };
}
