import { PrismaClient } from '@prisma/client';
import { env } from './env.js';
import { logger } from './logger.js';

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient | undefined };

/**
 * Prisma events go to the structured logger instead of stdout. Expected errors (e.g. a unique violation that the
 * API turns into 409) are logged at debug level by Prisma's 'error' channel; the error handler decides what's real.
 * Set PRISMA_LOG_QUERIES=true to trace SQL while debugging (never in production).
 */
function createClient(): PrismaClient {
  const client = new PrismaClient({
    log: [
      { emit: 'event', level: 'warn' },
      { emit: 'event', level: 'error' },
      ...(process.env.PRISMA_LOG_QUERIES === 'true' && env.NODE_ENV !== 'production' ? [{ emit: 'event' as const, level: 'query' as const }] : []),
    ],
  });
  client.$on('warn' as never, (e: { message: string }) => logger.warn({ prisma: e.message }, 'prisma warning'));
  client.$on('error' as never, (e: { message: string }) => logger.debug({ prisma: e.message }, 'prisma error'));
  client.$on('query' as never, (e: { query: string; duration: number }) => logger.debug({ sql: e.query, ms: e.duration }, 'sql'));
  return client;
}

export const prisma = globalForPrisma.prisma ?? createClient();

if (env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export async function connectDatabase(): Promise<void> {
  try {
    await prisma.$connect();
    logger.info('Database connected');
  } catch (error) {
    logger.fatal({ err: error }, 'Database connection failed');
    process.exit(1);
  }
}

export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
  logger.info('Database disconnected');
}
