import { api } from "@/lib/api-client";
import { mockStore } from "@/services/mock/store";
import { syncAllShops } from "@/services/sync";
import type { PlatformAnalytics, User, UserRole } from "@/types";

export const adminService = {
  /** Platform-wide figures, aggregated from real data by the server. */
  getAnalytics() {
    return api.get<PlatformAnalytics>("/admin/analytics");
  },

  async getUsers(role?: UserRole | "suspended"): Promise<User[]> {
    const params = role ? `?role=${role}` : "";
    const users = await api.get<User[]>(`/admin/users${params}`);
    mockStore.set({ users });
    return users;
  },

  async getUserById(id: string): Promise<User> {
    return api.get<User>(`/admin/users/${id}`);
  },

  async updateUser(id: string, patch: Partial<User>): Promise<User> {
    const user = await api.patch<User>(`/admin/users/${id}`, patch);
    mockStore.update((s) => {
      const idx = s.users.findIndex((u) => u.id === id);
      if (idx >= 0) s.users[idx] = user;
    });
    return user;
  },

  /** Approval requires every required document to be verified first (enforced by the server). */
  async approveShop(id: string, reason?: string): Promise<boolean> {
    await api.post(`/admin/shops/${id}/approve`, reason ? { reason } : {});
    await syncAllShops();
    return true;
  },

  async rejectShop(id: string, reason?: string): Promise<boolean> {
    await api.post(`/admin/shops/${id}/reject`, reason ? { reason } : {});
    await syncAllShops();
    return true;
  },

  async suspendShop(id: string, reason: string): Promise<boolean> {
    await api.post(`/admin/shops/${id}/suspend`, { reason });
    await syncAllShops();
    return true;
  },

  async verifyDocument(documentId: string): Promise<void> {
    await api.post(`/admin/shop-documents/${documentId}/verify`);
    await syncAllShops();
  },

  async rejectDocument(documentId: string, reason: string): Promise<void> {
    await api.post(`/admin/shop-documents/${documentId}/reject`, { reason });
    await syncAllShops();
  },
};
