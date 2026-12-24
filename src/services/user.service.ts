import { api } from "@/lib/api-client";
import { mockStore } from "@/services/mock/store";
import type { Address, User } from "@/types";

export const userService = {
  async getAddresses(userId: string): Promise<Address[]> {
    const addresses = await api.get<Address[]>("/addresses");
    mockStore.set({ addresses });
    return addresses;
  },

  async saveAddress(input: Omit<Address, "id"> & { id?: string }): Promise<Address> {
    let saved: Address;
    if (input.id) {
      saved = await api.patch<Address>(`/addresses/${input.id}`, input);
      mockStore.update((s) => {
        if (input.isDefault) s.addresses.forEach((a) => { if (a.userId === input.userId) a.isDefault = false; });
        const idx = s.addresses.findIndex((a) => a.id === input.id);
        if (idx >= 0) s.addresses[idx] = saved;
      });
    } else {
      saved = await api.post<Address>("/addresses", input);
      mockStore.update((s) => {
        if (input.isDefault) s.addresses.forEach((a) => { if (a.userId === input.userId) a.isDefault = false; });
        s.addresses.push(saved);
      });
    }
    return saved;
  },

  async deleteAddress(id: string): Promise<boolean> {
    await api.delete(`/addresses/${id}`);
    mockStore.update((s) => {
      s.addresses = s.addresses.filter((a) => a.id !== id);
    });
    return true;
  },

  getSelectedAddressId(): string | null {
    return mockStore.get().selectedAddressId;
  },

  setSelectedAddressId(id: string): void {
    mockStore.update((s) => {
      s.selectedAddressId = id;
    });
  },

  async updateProfile(id: string, patch: Partial<User>): Promise<User> {
    const user = await api.patch<User>(`/users/${id}`, patch);
    mockStore.update((s) => {
      const idx = s.users.findIndex((u) => u.id === id);
      if (idx >= 0) s.users[idx] = user;
    });
    return user;
  },
};
