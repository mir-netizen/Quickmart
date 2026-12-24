import { api, getRefreshToken } from "@/lib/api-client";
import { mockStore } from "@/services/mock/store";
import type { User } from "@/types";

function storeUser(user: User) {
  mockStore.update((s) => {
    const idx = s.users.findIndex((u) => u.id === user.id);
    if (idx >= 0) s.users[idx] = user;
    else s.users.push(user);
  });
}

/** The signed-in user's own account settings. Every change asks for the current password. */
export const accountService = {
  /** Other devices are signed out; this one stays signed in. */
  changePassword(currentPassword: string, newPassword: string) {
    return api.post<{ changed: true }>("/account/password", { currentPassword, newPassword, refreshToken: getRefreshToken() ?? undefined });
  },
  async changeEmail(currentPassword: string, email: string | null) {
    const user = await api.post<User>("/account/email", { currentPassword, email });
    storeUser(user);
    return user;
  },
  /** Step 1: sends a code to the NEW number. */
  requestPhoneChange(currentPassword: string, newPhone: string) {
    return api.post<{ sent: true; phone: string }>("/account/phone/request", { currentPassword, newPhone });
  },
  /** Step 2: the code proves you hold the new number. */
  async confirmPhoneChange(newPhone: string, code: string) {
    const user = await api.post<User>("/account/phone/confirm", { newPhone, code });
    storeUser(user);
    return user;
  },
  deleteAccount(password: string) {
    return api.request<{ deleted: true }>("DELETE", "/account", { password, confirm: "DELETE" });
  },
};
