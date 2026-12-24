import { api } from "@/lib/api-client";
import type { MerchantDashboard, MerchantEarnings } from "@/types";

export const merchantService = {
  /** Real figures for the merchant's own shop (the server knows which shop from the login). */
  getDashboard() {
    return api.get<MerchantDashboard>("/merchant/orders/dashboard");
  },
  getEarnings() {
    return api.get<MerchantEarnings>("/merchant/orders/earnings");
  },
};
