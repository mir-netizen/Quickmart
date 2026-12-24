import http from 'http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { connectRedis, disconnectRedis } from './config/redis.js';
import { initWebSocket, getIO } from './infrastructure/websocket/index.js';
import { scheduleCleanup } from './jobs/cleanup.js';
import { schedulePaymentExpiry } from './jobs/payment-expiry.js';

async function main() {
  await connectDatabase();
  await connectRedis();

  const app = createApp();
  const server = http.createServer(app);

  if (env.WEBSOCKET_ENABLED) initWebSocket(server);
  const cleanupTimer = scheduleCleanup();
  const expiryTimer = schedulePaymentExpiry();

  server.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV, websocket: env.WEBSOCKET_ENABLED }, `OneClick Backend running on http://localhost:${env.PORT} (API /api/v1, health /health)`);
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down gracefully');
    clearInterval(cleanupTimer);
    clearInterval(expiryTimer);

    // Force exit if draining takes too long.
    setTimeout(() => {
      logger.error('Forced shutdown after timeout');
      process.exit(1);
    }, 10_000).unref();

    if (env.WEBSOCKET_ENABLED) {
      try { getIO().close(); } catch { /* not initialised */ }
    }
    server.close(async () => {
      await disconnectDatabase();
      await disconnectRedis();
      logger.info('Server closed');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Unhandled promise rejection');
});

main().catch((err) => {
  logger.fatal({ err }, 'Failed to start server');
  process.exit(1);
});
