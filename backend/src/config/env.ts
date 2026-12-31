import { z } from 'zod';
import path from 'path';
import fs from 'fs';

// Load .env manually for simplicity (no dotenv dependency needed with tsx)
function loadEnvFile() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf-8');
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    // Remove surrounding quotes
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

loadEnvFile();

const envSchema = z.object({
  // Fail closed: an unset NODE_ENV is treated as production.
  NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
  PORT: z.coerce.number().default(8000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  REDIS_URL: z.string().default('redis://localhost:6379'),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_ISSUER: z.string().default('oneclick-api'),
  JWT_AUDIENCE: z.string().default('oneclick-clients'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('7d'),

  // Phone OTP (sign-up confirmation + OTP login). 'console' prints codes to the server log (development only).
  OTP_PROVIDER: z.enum(['console']).default('console'),
  OTP_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().nonnegative().default(60),
  OTP_MAX_PER_HOUR: z.coerce.number().int().positive().default(5),

  // Commercial settings
  PLATFORM_FEE_BPS: z.coerce.number().int().min(0).max(5000).default(0), // 0 = no platform fee yet; 1000 = 10%
  DELIVERY_FEE_PAISE: z.coerce.number().int().min(0).default(2000),
  MAX_CART_ITEM_QUANTITY: z.coerce.number().int().positive().default(20),
  // When true, orders are refused outside a shop's opening hours (shop-local time).
  ENFORCE_SHOP_HOURS: z.string().transform(v => v === 'true').default('true'),
  SHOP_TIMEZONE: z.string().default('Asia/Kolkata'),

  // UPI orders whose customer never submits a payment reference are cancelled after this many minutes (frees stock).
  UPI_PAYMENT_WINDOW_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
  // Shops must upload AND get FSSAI + PAN verified before approval. Optional for demos; always enforced in production.
  // Unset = on in production, off elsewhere.
  REQUIRE_SHOP_DOCUMENTS: z.enum(['true', 'false']).optional(),
  MAX_SHOPS_PER_MERCHANT: z.coerce.number().int().min(1).max(50).default(1),

  // Number of reverse proxies in front of the API (0 = none). Needed so rate limiting sees real client IPs.
  TRUST_PROXY_HOPS: z.coerce.number().int().nonnegative().default(0),

  // Public base URL of this API, used to build links to uploaded images (e.g. product photos).
  PUBLIC_API_URL: z.string().url().optional(),

  CORS_ALLOWED_ORIGINS: z.string().default('http://localhost:3000'),
  FRONTEND_URL: z.string().default('http://localhost:3000'),


  STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
  LOCAL_UPLOAD_DIR: z.string().default('./uploads'),

  WEBSOCKET_ENABLED: z.string().transform(v => v === 'true').default('true'),

  // Feedback pilot (e.g. on Vercel): no SMS provider, no file storage, no WebSockets.
  // Turns off phone verification, OTP features, uploads and live updates, and makes shop documents optional.
  // Must never be set for the real launch.
  PILOT_MODE: z.string().transform(v => v === 'true').default('false'),

  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(900000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().default(100),
  LOGIN_RATE_LIMIT_WINDOW_MS: z.coerce.number().default(900000),
  LOGIN_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().default(10),
}).superRefine((cfg, ctx) => {
  if (cfg.NODE_ENV === 'production' && !cfg.PILOT_MODE) {
    if (/change[-_ ]?me|example|placeholder|secret-key|your[-_]/i.test(cfg.JWT_SECRET)) {
      ctx.addIssue({ code: 'custom', path: ['JWT_SECRET'], message: 'JWT_SECRET looks like a placeholder; generate a random value' });
    }
    if (cfg.REQUIRE_SHOP_DOCUMENTS === 'false') {
      ctx.addIssue({ code: 'custom', path: ['REQUIRE_SHOP_DOCUMENTS'], message: 'Shop document verification cannot be disabled in production' });
    }
    if (cfg.OTP_PROVIDER === 'console') {
      ctx.addIssue({ code: 'custom', path: ['OTP_PROVIDER'], message: "OTP_PROVIDER 'console' is not allowed in production; configure a real SMS provider" });
    }
  }
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid environment configuration:');
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = parsed.data;

/** Absolute base URL of the API as browsers reach it. */
export const publicApiUrl: string = (env.PUBLIC_API_URL ?? `http://localhost:${env.PORT}/api/v1`).replace(/\/$/, '');

/** Whether shops need verified documents before approval (always true in real production; optional in the pilot). */
export const shopDocumentsRequired: boolean = env.PILOT_MODE
  ? env.REQUIRE_SHOP_DOCUMENTS === 'true'
  : env.NODE_ENV === 'production' || env.REQUIRE_SHOP_DOCUMENTS === 'true';

/**
 * What this deployment supports. The real launch has everything on; the feedback pilot (PILOT_MODE)
 * runs without an SMS provider, file storage or WebSockets. The frontend reads this from GET /api/v1/config.
 */
export const features = {
  pilot: env.PILOT_MODE,
  phoneVerification: !env.PILOT_MODE, // sign-up needs a code texted to the phone
  otp: !env.PILOT_MODE,               // OTP sign-in, forgot password, phone change
  uploads: !env.PILOT_MODE,           // product photos, UPI QR, shop documents
  realtime: env.WEBSOCKET_ENABLED && !env.PILOT_MODE,
  documentsRequired: shopDocumentsRequired,
} as const;

export type Env = z.infer<typeof envSchema>;
