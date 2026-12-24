import { api, ApiError } from "@/lib/api-client";
import { mockStore } from "@/services/mock/store";
import type { Cart } from "@/types";

export const cartService = {
  getCart(): Cart {
    return mockStore.get().cart;
  },

  async addToCart(input: { listingId: string; quantity?: number }): Promise<Cart> {
    try {
      const cart = await api.post<Cart>("/cart/items", input);
      mockStore.set({ cart });
      return cart;
    } catch (err) {
      // Handle shop conflict error — pass through to UI
      if (err instanceof ApiError && (err.code === "CART_SHOP_MISMATCH" || err.message === "CART_SHOP_CONFLICT")) {
        const details = err.details as { currentShop?: string; nextShop?: string } | undefined;
        const error = new Error("CART_SHOP_CONFLICT") as Error & { currentShop?: string; nextShop?: string };
        error.currentShop = details?.currentShop;
        error.nextShop = details?.nextShop;
        throw error;
      }
      throw err;
    }
  },

  async replaceCartAndAdd(input: { listingId: string; quantity?: number }): Promise<Cart> {
    const cart = await api.post<Cart>("/cart/replace-and-add", input);
    mockStore.set({ cart });
    return cart;
  },

  async setQuantity(listingId: string, quantity: number): Promise<Cart> {
    const cart = await api.patch<Cart>(`/cart/items/${listingId}`, { quantity });
    mockStore.set({ cart });
    return cart;
  },

  /** Throws a readable error if the coupon can't be used (expired, minimum not met, already used...). */
  async applyCoupon(code: string): Promise<Cart> {
    const cart = await api.post<Cart>("/cart/coupon", { code });
    mockStore.set({ cart });
    return cart;
  },

  async removeCoupon(): Promise<Cart> {
    const cart = await api.delete<Cart>("/cart/coupon");
    mockStore.set({ cart });
    return cart;
  },

  async clearCart(): Promise<boolean> {
    const cart = await api.delete<Cart>("/cart");
    mockStore.set({ cart });
    return true;
  },
};
