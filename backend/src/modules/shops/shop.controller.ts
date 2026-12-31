import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/database.js';
import { AppError } from '../../shared/errors/index.js';
import { shopDocumentsRequired } from '../../config/env.js';
import { REVERIFY_REASON } from './shop-setup.service.js';
import { toFrontendShopStatus } from '../../shared/constants/index.js';
import { assertShopAccess, getActiveShopId, shopVisibilityScope, isAdmin } from '../../auth/policies.js';
import type { UpdateShopInput } from './shop.validation.js';

function formatShop(shop: Record<string, unknown>) {
  const s = shop as Record<string, unknown> & {
    id: string; name: string; slug: string; merchantId: string; description: string | null;
    phone: string; address: string; city: string; pincode: string;
    deliveryRadiusKm: number; openTime: string; closeTime: string;
    image: string | null; banner: string | null;
    approvalStatus: string; operationalStatus: string;
    rating: number; reviewCount: number; distanceKm: number; etaMin: number; etaMax: number;
    submittedAt: Date; merchant?: { userId: string }; rejectionReason?: string | null;
    documents?: { id: string; name: string; documentType: string; reviewStatus: string; reviewNotes: string | null; storageKey: string | null; uploadedAt: Date }[];
    paymentSettings?: { active: boolean; upiId: string | null; qrImageKey: string | null } | null;
  };
  return {
    id: s.id,
    name: s.name,
    slug: s.slug,
    // The owner's USER id (what the frontends key users by), not the internal merchant-profile id.
    ownerId: s.merchant?.userId ?? s.merchantId,
    description: s.description || '',
    phone: s.phone,
    address: s.address,
    city: s.city,
    pincode: s.pincode,
    distanceKm: s.distanceKm,
    etaMin: s.etaMin,
    etaMax: s.etaMax,
    rating: s.rating,
    reviewCount: s.reviewCount,
    image: s.image || '',
    banner: s.banner || '',
    status: toFrontendShopStatus(s.approvalStatus, s.operationalStatus),
    hours: { open: s.openTime, close: s.closeTime },
    deliveryRadiusKm: s.deliveryRadiusKm,
    submittedAt: s.submittedAt instanceof Date ? s.submittedAt.toISOString() : String(s.submittedAt),
    documents: (s.documents || []).map((d) => ({
      id: d.id, name: d.name, type: d.documentType, status: d.reviewStatus,
      notes: d.reviewNotes || '', hasFile: Boolean(d.storageKey), uploadedAt: d.uploadedAt instanceof Date ? d.uploadedAt.toISOString() : String(d.uploadedAt),
    })),
    // Shown for rejected/suspended shops, and for a live shop that is offline while a replaced document is re-checked.
    rejectionReason: ['REJECTED', 'SUSPENDED'].includes(s.approvalStatus) || s.rejectionReason === REVERIFY_REASON ? s.rejectionReason || '' : '',
    documentsRequired: shopDocumentsRequired,
    acceptsUpi: Boolean(s.paymentSettings?.active && (s.paymentSettings.upiId || s.paymentSettings.qrImageKey)),
    isOpen: s.approvalStatus === 'APPROVED' && s.operationalStatus === 'OPEN',
  };
}

const SHOP_INCLUDE = {
  documents: true,
  merchant: { select: { userId: true } },
  paymentSettings: { select: { active: true, upiId: true, qrImageKey: true } },
} as const;

export class ShopController {
  /**
   * Public: approved shops. Merchants additionally see their own shops in any state.
   * Admins may filter by any status (`status=` / `includePending=true`); for everyone else those params are ignored.
   */
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const { status, includePending } = req.query;
      const where: Record<string, unknown> = {};

      if (isAdmin(req.user)) {
        if (typeof status === 'string' && status) {
          const statusMap: Record<string, string> = { active: 'APPROVED', draft: 'DRAFT', pending: 'PENDING', rejected: 'REJECTED', suspended: 'SUSPENDED' };
          where.approvalStatus = statusMap[status] || status.toUpperCase();
        } else if (includePending !== 'true') {
          where.approvalStatus = 'APPROVED';
        }
      } else {
        Object.assign(where, shopVisibilityScope(req.user));
      }

      const shops = await prisma.shop.findMany({ where, include: SHOP_INCLUDE, orderBy: { createdAt: 'desc' } });
      res.json({ success: true, data: shops.map((s) => formatShop(s as unknown as Record<string, unknown>)) });
    } catch (error) { next(error); }
  }

  /** Approved shops are public; pending/rejected/suspended ones are visible only to their owner and admins. */
  async getById(req: Request, res: Response, next: NextFunction) {
    try {
      const shop = await prisma.shop.findFirst({
        where: { id: req.params.id as string, ...shopVisibilityScope(req.user) },
        include: SHOP_INCLUDE,
      });
      if (!shop) throw new AppError('RESOURCE_NOT_FOUND', 'Shop not found');
      res.json({ success: true, data: formatShop(shop as unknown as Record<string, unknown>) });
    } catch (error) { next(error); }
  }

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string;
      assertShopAccess(req.user!, id);

      const body = req.body as UpdateShopInput;
      const data: Record<string, unknown> = {};
      if (body.name !== undefined) data.name = body.name;
      if (body.description !== undefined) data.description = body.description;
      if (body.phone !== undefined) data.phone = body.phone;
      if (body.address !== undefined) data.address = body.address;
      if (body.city !== undefined) data.city = body.city;
      if (body.pincode !== undefined) data.pincode = body.pincode;
      if (body.deliveryRadiusKm !== undefined) data.deliveryRadiusKm = body.deliveryRadiusKm;
      if (body.hours) { data.openTime = body.hours.open; data.closeTime = body.hours.close; }
      if (body.isOpen !== undefined) data.operationalStatus = body.isOpen ? 'OPEN' : 'CLOSED';

      const exists = await prisma.shop.findUnique({ where: { id }, select: { id: true } });
      if (!exists) throw new AppError('RESOURCE_NOT_FOUND', 'Shop not found');

      const updated = await prisma.shop.update({ where: { id }, data, include: SHOP_INCLUDE });
      res.json({ success: true, data: formatShop(updated as unknown as Record<string, unknown>) });
    } catch (error) { next(error); }
  }

  /** The caller's own (active) shop. */
  async getMyShop(req: Request, res: Response, next: NextFunction) {
    try {
      const shop = await prisma.shop.findUnique({ where: { id: getActiveShopId(req) }, include: SHOP_INCLUDE });
      if (!shop) throw new AppError('RESOURCE_NOT_FOUND', 'No shop found for this merchant');
      res.json({ success: true, data: formatShop(shop as unknown as Record<string, unknown>) });
    } catch (error) { next(error); }
  }
}

export const shopController = new ShopController();
