import type { Request, Response, NextFunction } from 'express';
import { logger } from '../config/logger.js';
import { expireUnpaidUpiOrders } from './payment-expiry.js';
import { runCleanup } from './cleanup.js';

/**
 * Serverless hosts (Vercel) freeze the process between requests, so timers can't run background jobs.
 * Instead, incoming API traffic triggers them: at most once a minute for UPI expiry and once an hour for cleanup,
 * per instance. The job runs before the request continues (work after a response may never run on serverless);
 * it is a single indexed query when there is nothing to do. Both jobs are idempotent, so overlapping
 * instances are safe. The normal server (src/server.ts) keeps using timers and never mounts this.
 */
const EXPIRY_EVERY_MS = 60_000;
const CLEANUP_EVERY_MS = 3_600_000;
let lastExpiry = 0;
let lastCleanup = 0;
let running: Promise<void> | null = null;

async function runDueJobs(now: number): Promise<void> {
  if (now - lastExpiry >= EXPIRY_EVERY_MS) {
    lastExpiry = now;
    await expireUnpaidUpiOrders().catch((err) => logger.warn({ err }, 'payment expiry failed'));
  }
  if (now - lastCleanup >= CLEANUP_EVERY_MS) {
    lastCleanup = now;
    await runCleanup().catch((err) => logger.warn({ err }, 'cleanup failed'));
  }
}

export function runJobsOnRequest(_req: Request, _res: Response, next: NextFunction): void {
  const now = Date.now();
  const due = now - lastExpiry >= EXPIRY_EVERY_MS || now - lastCleanup >= CLEANUP_EVERY_MS;
  if (!due && !running) return next();
  // Concurrent requests wait for the same run instead of starting another.
  running ??= runDueJobs(now).finally(() => { running = null; });
  running.then(() => next(), () => next());
}
