import { api } from "@/lib/api-client";
import { mockStore } from "@/services/mock/store";
import type { InventoryReason, ShopListing, CatalogProduct } from "@/types";

interface InventoryRow {
  listing: ShopListing;
  product: CatalogProduct;
  available: number;
  isLow: boolean;
}

export const inventoryService = {
  async getInventory(shopId: string): Promise<InventoryRow[]> {
    return api.get<InventoryRow[]>(`/inventory?shopId=${encodeURIComponent(shopId)}`);
  },

  async updateInventory(listingId: string, quantity: number, reason: InventoryReason): Promise<boolean> {
    await api.patch(`/inventory/${listingId}`, { quantity, reason });
    mockStore.update((s) => {
      const listing = s.listings.find((l) => l.id === listingId);
      if (listing) {
        listing.stock = quantity;
        if (listing.status !== "disabled") listing.status = quantity - listing.reserved <= 0 ? "out_of_stock" : "active";
      }
    });
    return true;
  },
};
