import { Router } from 'express';
import { authController } from './auth.controller.js';
import { requireFeature } from '../../middleware/feature.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { authenticate } from '../../middleware/auth.middleware.js';
import { loginRateLimiter, otpRateLimiter, registerRateLimiter, refreshRateLimiter } from '../../middleware/rate-limit.middleware.js';
import { registerSchema, loginSchema, otpRequestSchema, otpVerifySchema, refreshSchema, logoutSchema, resetPasswordSchema } from './auth.validation.js';

const router = Router();

router.post('/register', registerRateLimiter, validate(registerSchema), (req, res, next) => authController.register(req, res, next));
router.post('/login', loginRateLimiter, validate(loginSchema), (req, res, next) => authController.login(req, res, next));
router.post('/otp/request', requireFeature('otp'), otpRateLimiter, validate(otpRequestSchema), (req, res, next) => authController.requestOtp(req, res, next));
router.post('/otp/verify', requireFeature('otp'), otpRateLimiter, validate(otpVerifySchema), (req, res, next) => authController.verifyOtp(req, res, next));
router.post('/password/forgot', requireFeature('otp'), otpRateLimiter, validate(otpRequestSchema), (req, res, next) => authController.forgotPassword(req, res, next));
router.post('/password/reset', requireFeature('otp'), otpRateLimiter, validate(resetPasswordSchema), (req, res, next) => authController.resetPassword(req, res, next));
router.post('/refresh', refreshRateLimiter, validate(refreshSchema), (req, res, next) => authController.refresh(req, res, next));
router.post('/logout', authenticate, validate(logoutSchema), (req, res, next) => authController.logout(req, res, next));
router.get('/me', authenticate, (req, res, next) => authController.me(req, res, next));

export { router as authRoutes };
