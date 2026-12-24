import pino from 'pino';
import { env } from './env.js';

/**
 * Structured application logger. Never log request bodies, tokens, passwords or OTP codes.
 * In development output is human-readable; in other environments it is JSON (CloudWatch-friendly).
 */
export const logger = pino({
  level: env.LOG_LEVEL,
  redact: { paths: ['req.headers.authorization', 'password', 'passwordHash', 'refreshToken', 'accessToken', 'code'], censor: '[redacted]' },
  ...(env.NODE_ENV === 'development'
    ? { transport: { target: 'pino-pretty', options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } } }
    : {}),
});
