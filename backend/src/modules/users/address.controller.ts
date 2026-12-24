import { Request, Response, NextFunction } from 'express';
import type { Address } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { AppError } from '../../shared/errors/index.js';

const MAX_ADDRESSES = 20;

function format(a: Address) {
  return {
    id: a.id, userId: a.userId, label: a.label, recipientName: a.recipientName || undefined, phone: a.phone || undefined,
    line1: a.line1, line2: a.line2 || undefined, landmark: a.landmark || undefined,
    city: a.city, state: a.state || undefined, pincode: a.pincode, isDefault: a.isDefault,
  };
}

type AddressInput = {
  label?: string; recipientName?: string; phone?: string; line1?: string; line2?: string; landmark?: string;
  city?: string; state?: string; pincode?: string; isDefault?: boolean;
};

/** Every query is scoped to the caller's own user id: one user can never see or touch another's addresses. */
export class AddressController {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const addresses = await prisma.address.findMany({ where: { userId: req.user!.id }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] });
      res.json({ success: true, data: addresses.map(format) });
    } catch (error) { next(error); }
  }

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.id;
      const body = req.body as Required<Pick<AddressInput, 'label' | 'line1' | 'city' | 'pincode'>> & AddressInput;

      const created = await prisma.$transaction(async (tx) => {
        const count = await tx.address.count({ where: { userId } });
        if (count >= MAX_ADDRESSES) throw new AppError('VALIDATION_ERROR', `You can save at most ${MAX_ADDRESSES} addresses`);
        const makeDefault = body.isDefault === true || count === 0; // the first address is always the default
        if (makeDefault) await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
        return tx.address.create({
          data: {
            userId, label: body.label, recipientName: body.recipientName, phone: body.phone,
            line1: body.line1, line2: body.line2, landmark: body.landmark,
            city: body.city, state: body.state, pincode: body.pincode, isDefault: makeDefault,
          },
        });
      });
      res.status(201).json({ success: true, data: format(created) });
    } catch (error) { next(error); }
  }

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.id;
      const id = req.params.id as string;
      const { isDefault, ...fields } = req.body as AddressInput;

      const updated = await prisma.$transaction(async (tx) => {
        const existing = await tx.address.findFirst({ where: { id, userId } });
        if (!existing) throw new AppError('RESOURCE_NOT_FOUND', 'Address not found');
        if (isDefault === true) await tx.address.updateMany({ where: { userId, NOT: { id } }, data: { isDefault: false } });
        // Unsetting the default is done by making another address default, never by leaving none.
        return tx.address.update({ where: { id }, data: { ...fields, ...(isDefault === true ? { isDefault: true } : {}) } });
      });
      res.json({ success: true, data: format(updated) });
    } catch (error) { next(error); }
  }

  async remove(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.id;
      const id = req.params.id as string;
      await prisma.$transaction(async (tx) => {
        const address = await tx.address.findFirst({ where: { id, userId } });
        if (!address) throw new AppError('RESOURCE_NOT_FOUND', 'Address not found');
        await tx.address.delete({ where: { id } });
        if (address.isDefault) {
          const next = await tx.address.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' } });
          if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
        }
      });
      res.json({ success: true, data: true });
    } catch (error) { next(error); }
  }
}

export const addressController = new AddressController();
