"use client";

import { toast } from "sonner";
import { cartService } from "@/services/cart.service";
import { useStoreSnapshot } from "@/hooks/use-async";
import { DEFAULT_DELIVERY_FEE } from "@/lib/constants";

export function useCart() {
  const store = useStoreSnapshot();
  const cart = store.cart;
  const shop = store.shops.find((item) => item.id === cart.shopId) ?? null;
  // The server sends each item's details with the cart, so no catalogue lookup is needed.
  const lines = cart.items.map((item) => ({
    ...item,
    product: { name: item.name ?? "Item", brand: item.brand ?? "", unit: item.unit ?? "", image: item.image ?? "" },
    lineTotal: item.lineTotal ?? 0,
    unavailable: item.onSale === false,
  }));
  // Amounts come from the server whenever available, so what the customer sees is exactly what they're charged.
  const localSubtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const pricing = cart.pricing ?? {
    subtotal: localSubtotal,
    discount: 0,
    deliveryFee: lines.length ? DEFAULT_DELIVERY_FEE : 0,
    total: localSubtotal + (lines.length ? DEFAULT_DELIVERY_FEE : 0),
  };
  const { subtotal, discount, deliveryFee, total } = pricing;
  const coupon = cart.coupon ?? null;
  const couponError = cart.couponError ?? null;
  const count = cart.items.reduce((sum, line) => sum + line.quantity, 0);

  return {
    cart,
    shop,
    lines,
    subtotal,
    discount,
    deliveryFee,
    total,
    count,
    coupon,
    couponError,
    /** Re-throws only the "different shop" conflict (callers ask the customer); other errors are shown here. */
    async add(listingId: string, quantity = 1) {
      try {
        const next = await cartService.addToCart({ listingId, quantity });
        toast.success("Added to cart");
        return next;
      } catch (err) {
        if (isCartConflict(err)) throw err;
        toast.error(err instanceof Error ? err.message : "Could not add to cart");
        return undefined;
      }
    },
    async replaceAndAdd(listingId: string, quantity = 1) {
      const next = await cartService.replaceCartAndAdd({ listingId, quantity });
      toast.success("Started a new cart");
      return next;
    },
    async setQty(listingId: string, quantity: number) {
      try {
        await cartService.setQuantity(listingId, quantity);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not change the quantity");
      }
    },
    async applyCoupon(code: string) {
      await cartService.applyCoupon(code);
      toast.success("Coupon applied");
    },
    async removeCoupon() {
      await cartService.removeCoupon();
    },
    async clear() {
      await cartService.clearCart();
    },
  };
}

export type CartConflict = Error & { currentShop?: string; nextShop?: string };

export function isCartConflict(error: unknown): error is CartConflict {
  return error instanceof Error && error.message === "CART_SHOP_CONFLICT";
}
