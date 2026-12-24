import { api } from "@/lib/api-client";
import { mockStore } from "@/services/mock/store";
import type { Order, OrderStatus, PaymentMethod } from "@/types";

export const orderService = {
  async getOrders(filters?: { customerId?: string; shopId?: string; status?: OrderStatus }): Promise<Order[]> {
    const params = new URLSearchParams();
    if (filters?.shopId) params.set("shopId", filters.shopId);
    if (filters?.status) params.set("status", filters.status);
    const qs = params.toString();
    const orders = await api.get<Order[]>(`/orders${qs ? `?${qs}` : ""}`);
    mockStore.set({ orders });
    return orders;
  },

  async getOrderById(id: string): Promise<Order> {
    return api.get<Order>(`/orders/${id}`);
  },

  /**
   * `idempotencyKey` must be generated once per checkout attempt and reused on retries of that attempt:
   * the server then returns the same order instead of creating a duplicate.
   */
  async createOrder(input: { addressId: string; paymentMethod: PaymentMethod; notes?: string; idempotencyKey: string }): Promise<Order> {
    const order = await api.post<Order>(
      "/orders",
      { addressId: input.addressId, paymentMethod: input.paymentMethod, notes: input.notes || undefined },
      { headers: { "X-Idempotency-Key": input.idempotencyKey } },
    );
    // Add to store and clear cart
    mockStore.update((s) => {
      if (!s.orders.some((o) => o.id === order.id)) s.orders.unshift(order);
      s.cart = { shopId: null, items: [], couponCode: null };
    });
    return order;
  },

  /** Customer cancels their own order (allowed until the shop starts preparing it). */
  async cancelOrder(id: string, reason?: string): Promise<Order> {
    const order = await api.post<Order>(`/orders/${id}/cancel`, reason ? { reason } : {});
    mockStore.update((s) => {
      const idx = s.orders.findIndex((o) => o.id === id);
      if (idx >= 0) s.orders[idx] = order;
    });
    return order;
  },

  async advanceOrder(id: string, next?: OrderStatus): Promise<Order> {
    const order = await api.patch<Order>(`/merchant/orders/${id}/status`, { status: next });
    mockStore.update((s) => {
      const idx = s.orders.findIndex((o) => o.id === id);
      if (idx >= 0) s.orders[idx] = order;
    });
    return order;
  },

  async rejectOrder(id: string): Promise<Order> {
    const order = await api.post<Order>(`/merchant/orders/${id}/reject`, { reason: "Rejected by merchant" });
    mockStore.update((s) => {
      const idx = s.orders.findIndex((o) => o.id === id);
      if (idx >= 0) s.orders[idx] = order;
    });
    return order;
  },
};
