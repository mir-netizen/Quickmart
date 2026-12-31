import { api } from "@/lib/api-client";

export interface ShopReview { id: string; shopId: string; customerId: string; rating: number; comment: string; customerName: string; avatarInitials: string; createdAt: string }
export interface MyReview { id: string; rating: number; comment: string; createdAt: string }

export const reviewService = {
  forShop(shopId: string) {
    return api.get<ShopReview[]>(`/reviews/shop/${shopId}`);
  },
  forMyOrder(orderId: string) {
    return api.get<MyReview | null>(`/reviews/order/${orderId}`);
  },
  /** Only for a delivered order, once (the server enforces both). */
  create(orderId: string, rating: number, comment?: string) {
    return api.post<MyReview>("/reviews", { orderId, rating, comment: comment || undefined });
  },
};
