import { api } from "@/lib/api-client";
import { mockStore } from "@/services/mock/store";
import type { Shop, ShopStatus } from "@/types";

export const shopService = {
  async getShops(options?: { status?: ShopStatus; includePending?: boolean }): Promise<Shop[]> {
    const params = new URLSearchParams();
    if (options?.status) params.set("status", options.status);
    if (options?.includePending) params.set("includePending", "true");
    const qs = params.toString();
    const shops = await api.get<Shop[]>(`/shops${qs ? `?${qs}` : ""}`, { skipAuth: true });
    mockStore.set({ shops });
    return shops;
  },

  async getShopById(id: string): Promise<Shop> {
    return api.get<Shop>(`/shops/${id}`, { skipAuth: true });
  },

  async updateShop(id: string, patch: Partial<Shop>): Promise<Shop> {
    const updated = await api.patch<Shop>(`/shops/${id}`, patch);
    mockStore.update((s) => {
      const idx = s.shops.findIndex((shop) => shop.id === id);
      if (idx >= 0) s.shops[idx] = updated;
    });
    return updated;
  },

  async approveShop(id: string): Promise<boolean> {
    await api.post(`/admin/shops/${id}/approve`);
    mockStore.update((s) => {
      const shop = s.shops.find((item) => item.id === id);
      if (shop) {
        shop.status = "active";
        shop.isOpen = true;
        shop.documents = shop.documents.map((d) => ({ ...d, status: "verified" as const }));
      }
    });
    return true;
  },

  async rejectShop(id: string, reason?: string): Promise<boolean> {
    await api.post(`/admin/shops/${id}/reject`, { reason });
    mockStore.update((s) => {
      const shop = s.shops.find((item) => item.id === id);
      if (shop) {
        shop.status = "rejected";
        shop.isOpen = false;
      }
    });
    return true;
  },
};
