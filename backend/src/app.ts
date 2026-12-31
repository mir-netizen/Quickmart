import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env, features } from './config/env.js';
import { getCorsOptions } from './config/cors.js';
import { requestIdMiddleware } from './middleware/request-id.middleware.js';
import { requestLogMiddleware } from './middleware/request-log.middleware.js';
import { prisma } from './config/database.js';
import { isRedisAvailable } from './config/redis.js';
import { errorHandler } from './middleware/error-handler.middleware.js';
import { apiRateLimiter } from './middleware/rate-limit.middleware.js';
import { runJobsOnRequest } from './jobs/on-request.js';

// Module routes
import { authRoutes } from './modules/auth/auth.routes.js';
import { userRoutes } from './modules/users/user.routes.js';
import { addressRoutes } from './modules/users/address.routes.js';
import { shopRoutes } from './modules/shops/shop.routes.js';
import { categoryRoutes } from './modules/categories/category.routes.js';
import { catalogRoutes } from './modules/catalog/catalog.routes.js';
import { listingRoutes } from './modules/catalog/listing.routes.js';
import { inventoryRoutes } from './modules/inventory/inventory.routes.js';
import { cartRoutes } from './modules/cart/cart.routes.js';
import { orderRoutes } from './modules/orders/order.routes.js';
import { merchantOrderRoutes } from './modules/orders/merchant-order.routes.js';
import { shopSetupRoutes } from './modules/shops/shop-setup.routes.js';
import { merchantProductRoutes } from './modules/catalog/merchant-product.routes.js';
import { accountRoutes } from './modules/account/account.routes.js';
import { accountRequestRoutes } from './modules/admin/account-requests.js';
import { paymentRoutes } from './modules/payments/payment.routes.js';
import { adminRoutes } from './modules/admin/admin.routes.js';
import { reviewRoutes } from './modules/reviews/review.routes.js';
import { notificationRoutes } from './modules/notifications/notification.routes.js';

export interface AppOptions {
  /** Running as serverless functions (Vercel): no timers, so background jobs are triggered by API requests. */
  serverless?: boolean;
}

export function createApp(options: AppOptions = {}) {
  const app = express();
  app.disable('x-powered-by');
  // Behind a load balancer the real client IP comes from X-Forwarded-For; needed for per-client rate limits.
  if (env.TRUST_PROXY_HOPS > 0) app.set('trust proxy', env.TRUST_PROXY_HOPS);

  // ─── Security & parsing ──────────────────────────────────────────
  app.use(helmet());
  app.use(cors(getCorsOptions()));
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // ─── Request ID ─────────────────────────────────────────────────
  app.use(requestIdMiddleware);
  app.use(requestLogMiddleware);

  // ─── Rate limiting ──────────────────────────────────────────────
  app.use('/api/', apiRateLimiter);

  // ─── Health check ───────────────────────────────────────────────
  // Liveness: the process is up.
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });
  // Readiness: dependencies reachable. A load balancer should route traffic only while this returns 200.
  app.get('/health/ready', async (_req, res) => {
    let database = 'ok';
    try { await prisma.$queryRaw`SELECT 1`; } catch { database = 'unavailable'; }
    const redis = isRedisAvailable() ? 'ok' : 'unavailable';
    res.status(database === 'ok' ? 200 : 503).json({ status: database === 'ok' ? 'ready' : 'not_ready', database, redis });
  });

  // ─── API Routes ─────────────────────────────────────────────────
  const api = express.Router();

  // Public: which features this deployment supports (the frontend hides what is switched off).
  api.get('/config', (_req, res) => {
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ success: true, data: { features } });
  });

  api.use('/auth', authRoutes);
  api.use('/users', userRoutes);
  api.use('/account', accountRoutes);
  api.use('/addresses', addressRoutes);
  api.use('/shops', shopRoutes);
  api.use('/categories', categoryRoutes);
  api.use('/catalog/products', catalogRoutes);
  api.use('/listings', listingRoutes);
  api.use('/inventory', inventoryRoutes);
  api.use('/cart', cartRoutes);
  api.use('/orders', orderRoutes);
  api.use('/merchant/orders', merchantOrderRoutes);
  api.use('/merchant/shop', shopSetupRoutes);
  api.use('/merchant/products', merchantProductRoutes);
  api.use('/payments', paymentRoutes);
  api.use('/admin/account-requests', accountRequestRoutes);
  api.use('/admin', adminRoutes);
  api.use('/reviews', reviewRoutes);
  api.use('/notifications', notificationRoutes);

  if (options.serverless) app.use('/api/v1', runJobsOnRequest);
  app.use('/api/v1', api);

  // ─── 404 handler ────────────────────────────────────────────────
  app.use((_req, res) => {
    res.status(404).json({
      success: false,
      error: { code: 'RESOURCE_NOT_FOUND', message: 'Route not found' },
    });
  });

  // ─── Error handler (must be last) ──────────────────────────────
  app.use(errorHandler);

  return app;
}
