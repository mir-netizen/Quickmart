import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/database.js';
import { AppError } from '../../shared/errors/index.js';
import { parsePagination, paginationMeta, avatarInitials } from '../../shared/utils/index.js';
import { toFrontendUser, USER_INCLUDE } from '../../shared/formatters/user.js';
import { setAccountStatus } from '../../auth/account.service.js';
import { isAdmin } from '../../auth/policies.js';

export class UserController {
  /** A user may read only their own profile; admins may read any. Others get 404, not 403. */
  async getById(req: Request, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string;
      if (req.user!.id !== id && !isAdmin(req.user)) throw new AppError('RESOURCE_NOT_FOUND', 'User not found');
      const user = await prisma.user.findFirst({ where: { id, deletedAt: null }, include: USER_INCLUDE });
      if (!user) throw new AppError('RESOURCE_NOT_FOUND', 'User not found');
      res.json({ success: true, data: toFrontendUser(user) });
    } catch (error) { next(error); }
  }

  /** Self-service: name only. Status/role/phone/email are never editable through this endpoint. */
  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string;
      if (req.user!.id !== id) throw new AppError('RESOURCE_NOT_FOUND', 'User not found');
      const { name } = req.body as { name?: string };
      const data = name ? { name, avatarInitials: avatarInitials(name) } : {};
      const user = await prisma.user.update({ where: { id }, data, include: USER_INCLUDE });
      res.json({ success: true, data: toFrontendUser(user) });
    } catch (error) { next(error); }
  }

  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const { role, status } = req.query;
      const { page, limit, skip } = parsePagination(req.query.page as string, req.query.limit as string);
      const where: Record<string, unknown> = { deletedAt: null };
      if (role === 'suspended') { where.status = 'suspended'; }
      else if (typeof role === 'string' && role) { where.roles = { some: { role: role.toUpperCase() } }; }
      if (typeof status === 'string' && status) where.status = status;
      const [users, total] = await Promise.all([
        prisma.user.findMany({ where, skip, take: limit, include: USER_INCLUDE, orderBy: { createdAt: 'desc' } }),
        prisma.user.count({ where }),
      ]);
      res.json({ success: true, data: users.map(toFrontendUser), meta: paginationMeta(total, page, limit) });
    } catch (error) { next(error); }
  }
}

export const userController = new UserController();

/** Shared by the admin controller. */
export async function adminUpdateUser(req: Request, res: Response, next: NextFunction) {
  try {
    const id = req.params.id as string;
    const { name, status } = req.body as { name?: string; status?: 'active' | 'suspended' };

    if (name) {
      await prisma.user.update({ where: { id }, data: { name, avatarInitials: avatarInitials(name) } }).catch(() => {
        throw new AppError('RESOURCE_NOT_FOUND', 'User not found');
      });
    }
    if (status) await setAccountStatus(req.user!, id, status);

    const user = await prisma.user.findFirst({ where: { id, deletedAt: null }, include: USER_INCLUDE });
    if (!user) throw new AppError('RESOURCE_NOT_FOUND', 'User not found');
    res.json({ success: true, data: toFrontendUser(user) });
  } catch (error) { next(error); }
}
