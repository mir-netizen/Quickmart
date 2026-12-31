import { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireFeature } from '../../middleware/feature.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { otpRateLimiter, loginRateLimiter } from '../../middleware/rate-limit.middleware.js';
import { passwordSchema, phoneSchema } from '../auth/auth.validation.js';
import { accountService } from './account.service.js';

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password').max(128),
  newPassword: passwordSchema,
  refreshToken: z.string().min(20).max(512).optional(),
});
const changeEmailSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password').max(128),
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(255).nullable().or(z.literal('').transform(() => null)),
});
const phoneRequestSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password').max(128),
  newPhone: phoneSchema,
});
const phoneConfirmSchema = z.object({
  newPhone: phoneSchema,
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code'),
});
const deleteSchema = z.object({
  password: z.string().min(1, 'Enter your password').max(128),
  confirm: z.literal('DELETE', { errorMap: () => ({ message: 'Type DELETE to confirm' }) }),
});

const closureSchema = z.object({
  message: z.string().trim().min(10, 'Tell the platform briefly why (at least 10 characters)').max(2000),
});

const handle = (fn: (req: Request) => Promise<unknown>) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.json({ success: true, data: await fn(req) });
  } catch (error) { next(error); }
};

const router = Router();

// Mounted at /api/v1/account: the signed-in user's own account. Password checks are rate limited like logins.
router.post('/password', authenticate, loginRateLimiter, validate(changePasswordSchema),
  handle((req) => accountService.changePassword(req.user!, req.body.currentPassword, req.body.newPassword, req.body.refreshToken)));
router.post('/email', authenticate, loginRateLimiter, validate(changeEmailSchema),
  handle((req) => accountService.changeEmail(req.user!, req.body.currentPassword, req.body.email)));
router.post('/phone/request', requireFeature('otp'), authenticate, loginRateLimiter, otpRateLimiter, validate(phoneRequestSchema),
  handle((req) => accountService.requestPhoneChange(req.user!, req.body.currentPassword, req.body.newPhone)));
router.post('/phone/confirm', requireFeature('otp'), authenticate, otpRateLimiter, validate(phoneConfirmSchema),
  handle((req) => accountService.confirmPhoneChange(req.user!, req.body.newPhone, req.body.code)));
router.delete('/', authenticate, loginRateLimiter, validate(deleteSchema),
  handle((req) => accountService.deleteAccount(req.user!, req.body.password)));

// Shop owners: ask the platform to close the account (merchants can't self-delete).
router.post('/closure-request', authenticate, validate(closureSchema), handle((req) => accountService.requestClosure(req.user!, req.body.message)));
router.get('/requests', authenticate, handle((req) => accountService.myRequests(req.user!)));
router.post('/requests/:id/withdraw', authenticate, handle((req) => accountService.withdrawRequest(req.user!, req.params.id as string)));

export { router as accountRoutes };
