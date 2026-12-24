import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

function limiter(opts: { windowMs: number; max: number; message: string; skipSuccessfulRequests?: boolean }) {
  return rateLimit({
    windowMs: opts.windowMs,
    max: opts.max,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: opts.skipSuccessfulRequests ?? false,
    message: { success: false, error: { code: 'RATE_LIMITED', message: opts.message } },
  });
}

// NOTE: these use the in-memory store (per process). Before running multiple instances, back them with Redis.

/** General API limiter */
export const apiRateLimiter = limiter({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX_REQUESTS,
  message: 'Too many requests, please try again later',
});

/** Password login: only FAILED attempts count, so normal use is never throttled but guessing is. */
export const loginRateLimiter = limiter({
  windowMs: env.LOGIN_RATE_LIMIT_WINDOW_MS,
  max: env.LOGIN_RATE_LIMIT_MAX_REQUESTS,
  skipSuccessfulRequests: true,
  message: 'Too many login attempts, please try again later',
});

/** OTP request + verify (SMS cost and code guessing) */
export const otpRateLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many verification attempts, please try again later',
});

/** Account creation */
export const registerRateLimiter = limiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: 'Too many sign-up attempts, please try again later',
});

/** Refresh-token exchange */
export const refreshRateLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'Too many token refresh attempts, please try again later',
});
