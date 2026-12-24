import { api } from "@/lib/api-client";
import { syncCurrentUser, syncShops } from "@/services/sync";
import type { DocumentType, ShopSetup } from "@/types";

/** Merchant onboarding: create the shop, upload documents, set up UPI, submit for review. */
export const shopSetupService = {
  getSetup() {
    return api.get<ShopSetup>("/merchant/shop/setup");
  },
  async createShop(input: {
    name: string; description?: string; phone: string; address: string; city: string; state?: string; pincode: string;
    deliveryRadiusKm: number; hours: { open: string; close: string };
  }) {
    const setup = await api.post<ShopSetup>("/merchant/shop", input);
    // The user now owns a shop: refresh their profile (shopId) and the shop list.
    await Promise.all([syncCurrentUser(), syncShops()]);
    return setup;
  },
  uploadDocument(type: DocumentType, file: File) {
    return api.upload<ShopSetup>("PUT", `/merchant/shop/documents/${type}`, file);
  },
  async submitForReview() {
    const setup = await api.post<ShopSetup>("/merchant/shop/submit");
    await syncShops();
    return setup;
  },
  savePaymentSettings(input: { upiId: string; displayName?: string }) {
    return api.put<ShopSetup>("/merchant/shop/payment-settings", input);
  },
  uploadQr(file: File) {
    return api.upload<ShopSetup>("PUT", "/merchant/shop/payment-settings/qr", file);
  },
  removeQr() {
    return api.delete<ShopSetup>("/merchant/shop/payment-settings/qr");
  },
};
