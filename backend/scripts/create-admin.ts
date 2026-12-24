/**
 * Create the first (or another) platform administrator, without any demo password.
 *
 *   npm run admin:create -- --name "Asha Rao" --phone 9876543210 [--email asha@example.com]
 *
 * Password: taken from the ADMIN_PASSWORD environment variable if set, otherwise a strong random one is generated
 * and printed ONCE. Change it after first sign-in (Settings → Password).
 * If a user with that phone/email already exists, the script refuses unless --promote is passed, in which case
 * the existing account is given the ADMIN role and keeps its password.
 */
import crypto from 'crypto';
import * as argon2 from 'argon2';
import { prisma } from '../src/config/database.js';
import { normalizePhone, isValidPhone, normalizeEmail, avatarInitials } from '../src/shared/utils/index.js';
import { PASSWORD_HASH_OPTIONS } from '../src/modules/account/account.service.js';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

function strongPassword(): string {
  // 18 chars from an unambiguous alphabet + guaranteed letter and digit.
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const body = Array.from(crypto.randomBytes(16), (b) => alphabet[b % alphabet.length]).join('');
  return `${body}a7`;
}

async function main() {
  const name = arg('name')?.trim();
  const phone = normalizePhone(arg('phone') ?? '');
  const email = arg('email') ? normalizeEmail(arg('email')!) : null;
  const promote = process.argv.includes('--promote');

  if (!isValidPhone(phone)) throw new Error('--phone must be a valid 10-digit Indian mobile number');

  const existing = await prisma.user.findFirst({ where: { OR: [{ phone }, ...(email ? [{ email }] : [])], deletedAt: null }, include: { roles: true } });
  if (existing) {
    if (!promote) throw new Error('A user with this phone/email already exists. Re-run with --promote to make them an admin.');
    if (existing.roles.some((r) => r.role === 'ADMIN')) { console.log('That user is already an admin. Nothing to do.'); return; }
    await prisma.userRole.create({ data: { userId: existing.id, role: 'ADMIN' } });
    await prisma.auditLog.create({ data: { actorId: null, action: 'ADMIN_PROMOTED_BY_SCRIPT', targetType: 'user', targetId: existing.id } });
    console.log(`✅ ${existing.name} (${existing.phone}) is now an administrator. They keep their current password.`);
    return;
  }

  if (!name || name.length < 2) throw new Error('--name is required when creating a new admin');
  const supplied = process.env.ADMIN_PASSWORD;
  if (supplied && (supplied.length < 12 || !/[A-Za-z]/.test(supplied) || !/\d/.test(supplied))) {
    throw new Error('ADMIN_PASSWORD must be at least 12 characters with a letter and a number');
  }
  const password = supplied ?? strongPassword();

  const user = await prisma.user.create({
    data: {
      name, phone, email, passwordHash: await argon2.hash(password, PASSWORD_HASH_OPTIONS),
      status: 'active', phoneVerified: true, avatarInitials: avatarInitials(name),
      roles: { create: { role: 'ADMIN' } },
    },
  });
  await prisma.auditLog.create({ data: { actorId: null, action: 'ADMIN_CREATED_BY_SCRIPT', targetType: 'user', targetId: user.id } });

  console.log(`✅ Administrator created: ${name} (${phone})`);
  if (!supplied) {
    console.log(`   Temporary password (shown once, not stored anywhere): ${password}`);
    console.log('   Sign in at /admin/login and change it under Settings.');
  }
}

main()
  .catch((err) => { console.error(`❌ ${err instanceof Error ? err.message : err}`); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
