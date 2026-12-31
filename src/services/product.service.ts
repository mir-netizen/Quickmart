import { api } from "@/lib/api-client";
import { mockStore } from "@/services/mock/store";
import type { BrowseItem, CatalogProduct, Page, ShopListing, ListingStatus } from "@/types";

interface ListingWithProduct {
  listing: ShopListing;
  product: CatalogProduct;
}

interface ListingDetail {
  listing: ShopListing;
  product: CatalogProduct;
  shop: { id: string; name: string };
}

interface PopularItem {
  listing: ShopListing;
  product: CatalogProduct;
  shopId: string;
}

export const productService = {
  /** One page of products for admins (includeInactive shows hidden/archived ones too). */
  getProducts(filters: { query?: string; categoryId?: string; includeInactive?: boolean; page?: number; limit?: number } = {}) {
    const params = new URLSearchParams();
    if (filters.query) params.set("query", filters.query);
    if (filters.categoryId) params.set("categoryId", filters.categoryId);
    if (filters.includeInactive) params.set("includeInactive", "true");
    params.set("page", String(filters.page ?? 1));
    params.set("limit", String(filters.limit ?? 50));
    return api.get<Page<CatalogProduct & { ownerShopName: string | null }>>(`/catalog/products?${params}`);
  },

  getProductById(id: string): Promise<CatalogProduct> {
    return api.get<CatalogProduct>(`/catalog/products/${id}`);
  },

  /** One page of products on sale for customers: by shop, category and/or search text. */
  browse(filters: { shopId?: string; categoryId?: string; query?: string; page?: number; limit?: number } = {}) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) if (v !== undefined && v !== "") params.set(k, String(v));
    return api.get<Page<BrowseItem>>(`/listings/browse?${params}`);
  },

  async getShopProducts(
    shopId: string,
    filters?: { categoryId?: string; query?: string; status?: ListingStatus },
  ): Promise<ListingWithProduct[]> {
    const params = new URLSearchParams();
    if (filters?.categoryId) params.set("categoryId", filters.categoryId);
    if (filters?.query) params.set("query", filters.query);
    if (filters?.status) params.set("status", filters.status);
    const qs = params.toString();
    return api.get<ListingWithProduct[]>(`/listings/shop/${shopId}${qs ? `?${qs}` : ""}`, { skipAuth: true });
  },

  async getListing(listingId: string): Promise<ListingDetail> {
    return api.get<ListingDetail>(`/listings/${listingId}`, { skipAuth: true });
  },

  async getProductAvailability(productId: string, shopId?: string): Promise<ListingDetail> {
    const params = shopId ? `?shopId=${shopId}` : "";
    return api.get<ListingDetail>(`/listings/product/${productId}${params}`, { skipAuth: true });
  },

  async addProductToShop(input: { shopId: string; productId: string; price: number; stock: number }): Promise<ShopListing> {
    const listing = await api.post<ShopListing>(`/listings/shop/${input.shopId}`, input);
    mockStore.update((s) => s.listings.push(listing));
    return listing;
  },

  async updateListing(listingId: string, patch: { price?: number; status?: ListingStatus }): Promise<boolean> {
    await api.patch(`/listings/${listingId}`, patch);
    mockStore.update((s) => {
      const listing = s.listings.find((l) => l.id === listingId);
      if (listing) Object.assign(listing, patch);
    });
    return true;
  },

  /** Merchant creates their OWN product (with its shop listing and opening stock), then optionally a photo. */
  async createShopProduct(input: {
    name: string; brand: string; categoryId: string; size?: { value: number; unit: "g" | "kg" | "ml" | "L" | "pcs" };
    quantity: number; price: number; description?: string;
  }, photo?: File | null): Promise<{ product: CatalogProduct; listing: ShopListing; photoError?: string }> {
    const created = await api.post<{ product: CatalogProduct; listing: ShopListing }>("/merchant/products", input);
    let product = created.product;
    let photoError: string | undefined;
    if (photo) {
      try {
        product = await api.upload<CatalogProduct>("PUT", `/merchant/products/${created.product.id}/photo`, photo);
      } catch (err) {
        // The product exists either way; the photo can be added again later.
        photoError = err instanceof Error ? err.message : "Photo upload failed";
      }
    }
    mockStore.update((s) => {
      s.catalog.push(product);
      s.listings.push(created.listing);
    });
    return { product, listing: created.listing, photoError };
  },

  /** Edit a product the merchant's shop created (orders keep their own copy of the old details). */
  async updateShopProduct(productId: string, patch: {
    name?: string; brand?: string; categoryId?: string; size?: { value: number; unit: "g" | "kg" | "ml" | "L" | "pcs" } | null; description?: string;
  }): Promise<CatalogProduct> {
    const product = await api.patch<CatalogProduct>(`/merchant/products/${productId}`, patch);
    mockStore.update((s) => {
      const idx = s.catalog.findIndex((p) => p.id === productId);
      if (idx >= 0) s.catalog[idx] = product;
    });
    return product;
  },

  async uploadProductPhoto(productId: string, photo: File): Promise<CatalogProduct> {
    const product = await api.upload<CatalogProduct>("PUT", `/merchant/products/${productId}/photo`, photo);
    mockStore.update((s) => {
      const idx = s.catalog.findIndex((p) => p.id === productId);
      if (idx >= 0) s.catalog[idx] = product;
    });
    return product;
  },

  /** Removes it from the shop. Ever-ordered products are archived (history kept); others are deleted. */
  async deleteShopProduct(productId: string, shopId: string): Promise<{ removed: true; archived: boolean }> {
    const result = await api.delete<{ removed: true; archived: boolean }>(`/merchant/products/${productId}`);
    mockStore.update((s) => {
      s.listings = s.listings.filter((l) => !(l.productId === productId && l.shopId === shopId));
      s.catalog = s.catalog.filter((p) => !(p.id === productId && p.ownerShopId === shopId));
    });
    return result;
  },

  async getPopularProducts(): Promise<PopularItem[]> {
    return api.get<PopularItem[]>("/catalog/products/popular", { skipAuth: true });
  },



  async updateCatalogProduct(id: string, patch: Partial<CatalogProduct>): Promise<CatalogProduct> {
    const product = await api.patch<CatalogProduct>(`/catalog/products/${id}`, patch);
    mockStore.update((s) => {
      const idx = s.catalog.findIndex((p) => p.id === id);
      if (idx >= 0) s.catalog[idx] = product;
    });
    return product;
  },
};
