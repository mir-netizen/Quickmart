import { prisma } from '../config/database.js';
import { logger } from '../config/logger.js';

const HOUR = 3_600_000;

/** Delete auth rows that can never be used again, so these tables don't grow forever. */
export async function runCleanup(): Promise<void> {
  const now = Date.now();
  const [sessions, otps] = await Promise.all([
    prisma.session.deleteMany({
      where: { OR: [{ expiresAt: { lt: new Date(now - 24 * HOUR) } }, { revokedAt: { lt: new Date(now - 30 * 24 * HOUR) } }] },
    }),
    prisma.otpChallenge.deleteMany({ where: { expiresAt: { lt: new Date(now - 24 * HOUR) } } }),
  ]);
  if (sessions.count || otps.count) logger.info({ sessions: sessions.count, otpChallenges: otps.count }, 'cleanup removed expired auth records');
}

/** Hourly, in-process. Safe to run on several instances at once (deletes are idempotent). */
export function scheduleCleanup(): NodeJS.Timeout {
  const tick = () => runCleanup().catch((err) => logger.warn({ err }, 'cleanup failed'));
  setTimeout(tick, 60_000).unref();
  const timer = setInterval(tick, HOUR);
  timer.unref();
  return timer;
}
