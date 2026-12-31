import type { Request, Response, NextFunction } from 'express';
import { authService, type SessionMeta } from './auth.service.js';

function sessionMeta(req: Request): SessionMeta {
  return { userAgent: req.headers['user-agent'], ipAddress: req.ip };
}

export class AuthController {
  async register(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await authService.register(req.body, sessionMeta(req));
      res.status(201).json({ success: true, data: result });
    } catch (error) { next(error); }
  }

  async login(req: Request, res: Response, next: NextFunction) {
    try {
      res.json({ success: true, data: await authService.login(req.body, sessionMeta(req)) });
    } catch (error) { next(error); }
  }

  /** Same response whether or not the phone is registered. */
  async requestOtp(req: Request, res: Response, next: NextFunction) {
    try {
      await authService.requestOtp(req.body.phone);
      res.json({ success: true, data: { sent: true } });
    } catch (error) { next(error); }
  }

  async verifyOtp(req: Request, res: Response, next: NextFunction) {
    try {
      res.json({ success: true, data: await authService.verifyOtp(req.body, sessionMeta(req)) });
    } catch (error) { next(error); }
  }

  /** Same response whether or not the phone is registered. */
  async forgotPassword(req: Request, res: Response, next: NextFunction) {
    try {
      await authService.requestOtp(req.body.phone);
      res.json({ success: true, data: { sent: true } });
    } catch (error) { next(error); }
  }

  async resetPassword(req: Request, res: Response, next: NextFunction) {
    try {
      res.json({ success: true, data: await authService.resetPassword(req.body, sessionMeta(req)) });
    } catch (error) { next(error); }
  }

  async logout(req: Request, res: Response, next: NextFunction) {
    try {
      await authService.logout(req.user!.id, req.body.refreshToken);
      res.json({ success: true, data: { message: 'Logged out successfully' } });
    } catch (error) { next(error); }
  }

  async me(req: Request, res: Response, next: NextFunction) {
    try {
      res.json({ success: true, data: await authService.getCurrentUser(req.user!.id) });
    } catch (error) { next(error); }
  }

  async refresh(req: Request, res: Response, next: NextFunction) {
    try {
      res.json({ success: true, data: await authService.refreshTokens(req.body.refreshToken, sessionMeta(req)) });
    } catch (error) { next(error); }
  }
}

export const authController = new AuthController();
