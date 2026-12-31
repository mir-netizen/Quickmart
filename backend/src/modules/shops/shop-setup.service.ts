import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../../config/database.js';
import { env, shopDocumentsRequired } from '../../config/env.js';
import { AppError } from '../../shared/errors/index.js';
import { slugify } from '../../shared/utils/index.js';
import { toFrontendShopStatus } from '../../shared/constants/index.js';
import type { Principal } from '../../auth/principal.js';
import { isAdmin, ownsShop } from '../../auth/policies.js';
import { storage, deleteQuietly } from '../../infrastructure/storage/index.js';
import { requireFileType } from '../../middleware/upload.middleware.js';
import { emitToAdmins, subscribeUserToShop } from '../../infrastructure/websocket/index.js';
import { notifyAdmins, pushNotification } from '../notifications/notification.service.js';

/** A shop cannot be approved (and therefore cannot sell) until these are uploaded AND verified by an admin. */
export const REQUIRED_DOCUMENTS = ['FSSAI', 'PAN'] as const;
export const OPTIONAL_DOCUMENTS = ['GST', 'OTHER'] as const;
export type DocumentType = (typeof REQUIRED_DOCUMENTS)[number] | (typeof OPTIONAL_DOCUMENTS)[number];

const DOCUMENT_NAMES: Record<DocumentType, string> = {
  FSSAI: 'FSSAI food licence', PAN: 'PAN card', GST: 'GST certificate', OTHER: 'Other document',
};

/**
 * Marker reason on a shop that was live, replaced a document, and is offline until that document is re-verified.
 * Verifying the last outstanding document puts such a shop back online automatically.
 */
export const REVERIFY_REASON = 'Offline until a replaced document is verified';

/** Shop states in which the owner may still change what the admin reviews. */
const EDITABLE: string[] = ['DRAFT', 'PENDING', 'REJECTED', 'APPROVED'];

export interface CreateShopInput {
  name: string; description?: string; phone: string; address: string; city: string; state?: string; pincode: string;
  deliveryRadiusKm: number; hours: { open: string; close: string };
}

export class ShopSetupService {
  /** Everything the onboarding screen needs, whether or not the merchant has created a shop yet. */
  async status(principal: Principal) {
    const shopId = principal.shopId;
    if (!shopId) {
      return {
        shop: null, documents: [], paymentSettings: null,
        requiredDocuments: [...REQUIRED_DOCUMENTS], optionalDocuments: [...OPTIONAL_DOCUMENTS],
        canCreateShop: true, canSubmit: false, missing: ['Create your shop'], documentsRequired: shopDocumentsRequired,
      };
    }
    const shop = await prisma.shop.findUniqueOrThrow({ where: { id: shopId }, include: { documents: true, paymentSettings: true } });
    const missing: string[] = [];
    // In demos documents are optional; in production every required document must be uploaded.
    for (const type of shopDocumentsRequired ? REQUIRED_DOCUMENTS : []) {
      const doc = shop.documents.find((d) => d.documentType === type);
      if (!doc || !doc.storageKey) missing.push(`Upload your ${DOCUMENT_NAMES[type]}`);
      else if (doc.reviewStatus === 'rejected') missing.push(`Re-upload your ${DOCUMENT_NAMES[type]} (rejected)`);
    }
    const ps = shop.paymentSettings;

    return {
      shop: {
        id: shop.id, name: shop.name,
        status: toFrontendShopStatus(shop.approvalStatus, shop.operationalStatus),
        rejectionReason: ['REJECTED', 'SUSPENDED'].includes(shop.approvalStatus) || shop.rejectionReason === REVERIFY_REASON ? shop.rejectionReason || '' : '',
        submittedAt: shop.approvalStatus === 'DRAFT' ? null : shop.submittedAt.toISOString(),
      },
      documents: shop.documents.map((d) => ({
        id: d.id, type: d.documentType, name: d.name, status: d.reviewStatus, notes: d.reviewNotes || '',
        hasFile: Boolean(d.storageKey), uploadedAt: d.uploadedAt.toISOString(),
      })),
      paymentSettings: ps ? { upiId: ps.upiId || '', displayName: ps.displayName || '', hasQr: Boolean(ps.qrImageKey), active: ps.active } : null,
      requiredDocuments: [...REQUIRED_DOCUMENTS], optionalDocuments: [...OPTIONAL_DOCUMENTS],
      canCreateShop: principal.shopIds.length < env.MAX_SHOPS_PER_MERCHANT,
      canSubmit: ['DRAFT', 'REJECTED'].includes(shop.approvalStatus) && missing.length === 0,
      missing,
      documentsRequired: shopDocumentsRequired,
    };
  }

  /** Create the merchant's shop. It starts as a DRAFT: invisible to customers and unable to take orders. */
  async createShop(principal: Principal, input: CreateShopInput) {
    const profile = await prisma.merchantProfile.findUnique({ where: { userId: principal.id }, include: { _count: { select: { shops: true } } } });
    if (!profile) throw new AppError('FORBIDDEN', 'Only merchant accounts can create a shop');
    if (profile._count.shops >= env.MAX_SHOPS_PER_MERCHANT) {
      throw new AppError('RESOURCE_CONFLICT', env.MAX_SHOPS_PER_MERCHANT === 1 ? 'You already have a shop' : `You can have at most ${env.MAX_SHOPS_PER_MERCHANT} shops`);
    }

    const base = slugify(`${input.name}-${input.city}`).slice(0, 180) || 'shop';
    let slug = base;
    for (let i = 2; await prisma.shop.findUnique({ where: { slug }, select: { id: true } }); i++) slug = `${base}-${i}`;

    const shop = await prisma.shop.create({
      data: {
        merchantId: profile.id, name: input.name, slug, description: input.description || null,
        phone: input.phone, address: input.address, city: input.city, state: input.state || null, pincode: input.pincode,
        deliveryRadiusKm: input.deliveryRadiusKm, openTime: input.hours.open, closeTime: input.hours.close,
        approvalStatus: 'DRAFT', operationalStatus: 'CLOSED',
      },
    });
    subscribeUserToShop(principal.id, shop.id);
    return this.status({ ...principal, shopIds: [...principal.shopIds, shop.id], shopId: principal.shopId ?? shop.id });
  }

  /** Upload (or replace) one document. A replacement always goes back to review. */
  async uploadDocument(principal: Principal, shopId: string, type: DocumentType, file: { buffer: Buffer; originalname: string }) {
    const shop = await prisma.shop.findUnique({ where: { id: shopId }, select: { id: true, name: true, approvalStatus: true } });
    if (!shop) throw new AppError('RESOURCE_NOT_FOUND', 'Shop not found');
    if (!EDITABLE.includes(shop.approvalStatus)) throw new AppError('FORBIDDEN', 'Documents cannot be changed while the shop is suspended');

    const detected = requireFileType(file.buffer, ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
    const key = `shops/${shopId}/documents/${type.toLowerCase()}-${uuidv4()}.${detected.ext}`;
    await storage.put(key, file.buffer, detected.mime);

    const previous = await prisma.shopDocument.findUnique({ where: { shopId_documentType: { shopId, documentType: type } } });
    const fields = {
      name: DOCUMENT_NAMES[type], storageKey: key, contentType: detected.mime, sizeBytes: file.buffer.length,
      originalName: file.originalname.slice(0, 255), uploadedBy: principal.id, uploadedAt: new Date(),
      reviewStatus: 'submitted', reviewNotes: null, reviewedBy: null, reviewedAt: null,
    };
    const notes = await prisma.$transaction(async (tx) => {
      await tx.shopDocument.upsert({
        where: { shopId_documentType: { shopId, documentType: type } },
        create: { shopId, documentType: type, ...fields },
        update: fields,
      });
      // A live shop that changes a document goes offline until an admin has checked the new one.
      if (shop.approvalStatus === 'APPROVED') {
        await tx.shop.updateMany({ where: { id: shopId, approvalStatus: 'APPROVED' }, data: { approvalStatus: 'PENDING', rejectionReason: REVERIFY_REASON } });
        await tx.auditLog.create({ data: { actorId: principal.id, action: 'SHOP_OFFLINE_FOR_REVERIFICATION', targetType: 'shop', targetId: shopId, metadata: { documentType: type } } });
      }
      // A replacement on a live or submitted shop needs a fresh look from an admin.
      return ['PENDING', 'APPROVED'].includes(shop.approvalStatus)
        ? notifyAdmins(tx, { type: 'SHOP_DOCUMENT_UPLOADED', title: 'Document to review', message: `${shop.name} uploaded a new ${DOCUMENT_NAMES[type]}.`, relatedEntity: 'shop', relatedEntityId: shopId })
        : [];
    }).catch(async (error) => {
      deleteQuietly(key); // keep storage and database consistent
      throw error;
    });

    deleteQuietly(previous?.storageKey);
    notes.forEach(pushNotification);
    if (shop.approvalStatus === 'APPROVED') {
      try { emitToAdmins('SHOP_STATUS_UPDATED', { shopId, status: 'pending' }); } catch { /* best-effort */ }
    }
    return this.status(principal);
  }

  /** Send the shop for admin review. Allowed from DRAFT, or from REJECTED after fixing what was wrong. */
  async submitForReview(principal: Principal, shopId: string) {
    const current = await this.status(principal);
    if (!current.shop) throw new AppError('RESOURCE_NOT_FOUND', 'Create your shop first');
    if (!current.canSubmit) {
      throw new AppError('VALIDATION_ERROR', current.missing.length ? `Before submitting: ${current.missing.join('; ')}` : 'This shop cannot be submitted in its current state', { missing: current.missing });
    }

    const notes = await prisma.$transaction(async (tx) => {
      const moved = await tx.shop.updateMany({
        where: { id: shopId, approvalStatus: { in: ['DRAFT', 'REJECTED'] } },
        data: { approvalStatus: 'PENDING', submittedAt: new Date(), rejectionReason: null, rejectedAt: null, rejectedBy: null },
      });
      if (moved.count !== 1) throw new AppError('RESOURCE_CONFLICT', 'Shop was updated by someone else, please refresh');
      await tx.auditLog.create({ data: { actorId: principal.id, action: 'SHOP_SUBMITTED', targetType: 'shop', targetId: shopId } });
      return notifyAdmins(tx, {
        type: 'SHOP_SUBMITTED', title: 'Shop awaiting approval', message: `${current.shop!.name} was submitted for review.`,
        relatedEntity: 'shop', relatedEntityId: shopId,
      });
    });

    notes.forEach(pushNotification);
    try { emitToAdmins('SHOP_STATUS_UPDATED', { shopId, status: 'pending' }); } catch { /* best-effort */ }
    return this.status(principal);
  }

  // ─── Payment settings (where customers pay this shop by UPI) ──────────────

  async savePaymentSettings(principal: Principal, shopId: string, input: { upiId: string; displayName?: string }) {
    await prisma.shopPaymentSetting.upsert({
      where: { shopId },
      create: { shopId, upiId: input.upiId, displayName: input.displayName || null, active: true },
      update: { upiId: input.upiId, displayName: input.displayName || null, active: true },
    });
    await prisma.auditLog.create({ data: { actorId: principal.id, action: 'SHOP_PAYMENT_SETTINGS_UPDATED', targetType: 'shop', targetId: shopId, metadata: { upiId: input.upiId } } });
    return this.status(principal);
  }

  async uploadQr(principal: Principal, shopId: string, file: { buffer: Buffer }) {
    const detected = requireFileType(file.buffer, ['image/png', 'image/jpeg', 'image/webp']);
    const key = `shops/${shopId}/payment-qr/${uuidv4()}.${detected.ext}`;
    await storage.put(key, file.buffer, detected.mime);
    const previous = await prisma.shopPaymentSetting.findUnique({ where: { shopId } });
    try {
      await prisma.shopPaymentSetting.upsert({
        where: { shopId },
        create: { shopId, qrImageKey: key, qrContentType: detected.mime, active: true },
        update: { qrImageKey: key, qrContentType: detected.mime, active: true },
      });
    } catch (error) {
      deleteQuietly(key);
      throw error;
    }
    deleteQuietly(previous?.qrImageKey);
    await prisma.auditLog.create({ data: { actorId: principal.id, action: 'SHOP_PAYMENT_QR_UPDATED', targetType: 'shop', targetId: shopId } });
    return this.status(principal);
  }

  async removeQr(principal: Principal, shopId: string) {
    const previous = await prisma.shopPaymentSetting.findUnique({ where: { shopId } });
    if (previous?.qrImageKey) {
      await prisma.shopPaymentSetting.update({ where: { shopId }, data: { qrImageKey: null, qrContentType: null } });
      deleteQuietly(previous.qrImageKey);
    }
    return this.status(principal);
  }

  // ─── Files ───────────────────────────────────────────────────────────────

  /** A shop's UPI QR: public for approved shops (customers pay with it), otherwise owner/admin only. */
  async readQr(principal: Principal | undefined, shopId: string) {
    const shop = await prisma.shop.findUnique({ where: { id: shopId }, select: { approvalStatus: true, paymentSettings: true } });
    const visible = shop && (shop.approvalStatus === 'APPROVED' || (principal && (isAdmin(principal) || ownsShop(principal, shopId))));
    const ps = shop?.paymentSettings;
    if (!visible || !ps?.qrImageKey || !ps.active) throw new AppError('RESOURCE_NOT_FOUND', 'QR code not found');
    return { data: await storage.get(ps.qrImageKey), contentType: ps.qrContentType || 'image/png', filename: 'upi-qr' };
  }

  /** A KYC document: only the shop's owner and admins. Everyone else gets 404. */
  async readDocument(principal: Principal, documentId: string) {
    const doc = await prisma.shopDocument.findUnique({ where: { id: documentId } });
    if (!doc || !doc.storageKey || !(isAdmin(principal) || ownsShop(principal, doc.shopId))) {
      throw new AppError('RESOURCE_NOT_FOUND', 'Document not found');
    }
    return { data: await storage.get(doc.storageKey), contentType: doc.contentType || 'application/octet-stream', filename: `${doc.documentType.toLowerCase()}-${doc.id.slice(0, 8)}` };
  }
}

export const shopSetupService = new ShopSetupService();
