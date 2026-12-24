import { primaryRole } from '../../auth/principal.js';

interface UserRow {
  id: string;
  name: string;
  email: string | null;
  phone: string;
  status: string;
  avatarInitials: string;
  createdAt: Date;
  roles: { role: string }[];
  merchantProfile?: { shops: { id: string }[] } | null;
}

/** The single user shape the frontends consume. Never includes credentials or provider ids. */
export function toFrontendUser(user: UserRow) {
  const shopId = user.merchantProfile?.shops?.[0]?.id;
  return {
    id: user.id,
    name: user.name,
    email: user.email || '',
    phone: user.phone,
    role: primaryRole(user.roles.map((r) => r.role)).toLowerCase(),
    status: user.status,
    createdAt: user.createdAt.toISOString(),
    avatarInitials: user.avatarInitials,
    ...(shopId ? { shopId } : {}),
  };
}

export const USER_INCLUDE = {
  roles: true,
  merchantProfile: { include: { shops: { select: { id: true }, orderBy: { createdAt: 'asc' as const } } } },
} as const;
