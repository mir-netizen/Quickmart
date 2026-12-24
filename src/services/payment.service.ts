import { api } from "@/lib/api-client";
import { mockStore } from "@/services/mock/store";
import type { OrderPayment, PaymentRecord, Receipt, Refund } from "@/types";

export const paymentService = {
  /** Admin: all payments. Merchant: their shop's payments. */
  async getPayments(): Promise<PaymentRecord[]> {
    const payments = await api.get<PaymentRecord[]>("/payments");
    mockStore.set({ payments });
    return payments;
  },

  // ─── One order's payment ──────────────────────────────────────────────
  getOrderPayment(orderId: string) {
    return api.get<OrderPayment>(`/orders/${orderId}/payment`);
  },
  /** Customer reports a UPI payment by its 12-digit reference. */
  submitPayment(orderId: string, utr: string) {
    return api.post<OrderPayment>(`/orders/${orderId}/payment/submit`, { utr });
  },
  /** Shop (or admin) confirms the money arrived. */
  confirmPayment(orderId: string, note?: string) {
    return api.post<OrderPayment>(`/orders/${orderId}/payment/confirm`, note ? { note } : {});
  },
  /** Shop (or admin) says the money did not arrive. */
  rejectPayment(orderId: string, reason: string) {
    return api.post<OrderPayment>(`/orders/${orderId}/payment/reject`, { reason });
  },
  getReceipt(orderId: string) {
    return api.get<Receipt>(`/orders/${orderId}/receipt`);
  },

  // ─── Refunds ──────────────────────────────────────────────────────────
  async getRefunds(): Promise<Refund[]> {
    const refunds = await api.get<Refund[]>("/payments/refunds");
    mockStore.set({ refunds });
    return refunds;
  },
  /** Admin only. */
  async decideRefund(id: string, decision: "approved" | "rejected", note?: string): Promise<Refund[]> {
    const refunds = await api.patch<Refund[]>(`/payments/refunds/${id}`, { decision, note: note || undefined });
    mockStore.set({ refunds });
    return refunds;
  },
  /** Merchant (own shop) or admin: record the money sent back. */
  async markRefundProcessed(id: string, refundRef: string): Promise<Refund[]> {
    const refunds = await api.post<Refund[]>(`/payments/refunds/${id}/process`, { refundRef });
    mockStore.set({ refunds });
    return refunds;
  },
  /** Admin: open a refund on a paid order. */
  createRefund(orderId: string, amount: number, reason: string) {
    return api.post<Refund[]>("/payments/refunds", { orderId, amount, reason });
  },
};
