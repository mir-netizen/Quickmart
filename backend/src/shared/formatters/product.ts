import { publicApiUrl } from '../../config/env.js';
import { paiseToRupees } from '../constants/index.js';

export interface ProductRow {
  id: string; name: string; brand: string | null; categoryId: string; description: string | null; unit: string;
  mrpPaise: number; image: string | null; imageKey?: string | null; shopId?: string | null; active: boolean; updatedAt?: Date;
}

/** URL of a product's picture: an uploaded photo (served by this API) or the catalogue's external image. */
export function productImageUrl(p: Pick<ProductRow, 'id' | 'image' | 'imageKey' | 'updatedAt'>): string {
  if (p.imageKey) return `${publicApiUrl}/catalog/products/${p.id}/image?v=${p.updatedAt ? p.updatedAt.getTime() : 0}`;
  return p.image || '';
}

/** The single product shape all frontends consume. */
export function toFrontendProduct(p: ProductRow) {
  return {
    id: p.id, name: p.name, brand: p.brand || '', categoryId: p.categoryId,
    description: p.description || '', unit: p.unit, mrp: paiseToRupees(p.mrpPaise),
    image: productImageUrl(p), active: p.active,
    /** Set when a shop created this product for itself (not part of the platform catalogue). */
    ownerShopId: p.shopId ?? null,
  };
}
