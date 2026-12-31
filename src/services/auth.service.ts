import { api, setTokens, clearTokens, getRefreshToken } from "@/lib/api-client";
import { mockStore, setAuthSession } from "@/services/mock/store";
import { syncPublicData, syncUserData, syncAllShops, syncAdminUsers } from "@/services/sync";
import type { User } from "@/types";

interface AuthResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
}

async function handleAuthResponse(data: AuthResponse): Promise<User> {
  setTokens(data.accessToken, data.refreshToken);
  setAuthSession({ userId: data.user.id, role: data.user.role });

  mockStore.update((s) => {
    const idx = s.users.findIndex((u) => u.id === data.user.id);
    if (idx >= 0) s.users[idx] = data.user;
    else s.users.push(data.user);
  });

  // Shops and listings are viewer-aware, so reload them now that we know who is asking.
  await Promise.all([syncPublicData(), syncUserData()]);
  if (data.user.role === "admin") {
    await Promise.all([syncAllShops(), syncAdminUsers()]);
  }
  return data.user;
}

/**
 * Identity calls. The backend mirrors Amazon Cognito's flows (sign-up + confirm, password sign-in,
 * passwordless OTP, refresh), so when Cognito replaces the local provider only this file changes.
 */
export const authService = {
  /** Phone number or email + password. Throws ApiError code PHONE_NOT_VERIFIED if the phone still needs confirming. */
  async login(identifier: string, password: string): Promise<User> {
    const data = await api.post<AuthResponse>("/auth/login", { identifier, password }, { skipAuth: true });
    return handleAuthResponse(data);
  },

  /**
   * Creates an account. Normally it is unconfirmed and a code is sent to the phone (the user is NOT signed in yet).
   * In the feedback pilot there is no phone verification: the backend signs the user in straight away.
   */
  async register(input: { name: string; phone: string; email?: string; password: string; accountType?: "customer" | "merchant" }): Promise<{ phone: string; user: User | null }> {
    const data = await api.post<{ phone: string; verificationRequired: boolean } & Partial<AuthResponse>>("/auth/register", input, { skipAuth: true });
    if (!data.verificationRequired && data.user && data.accessToken && data.refreshToken) {
      const user = await handleAuthResponse({ user: data.user, accessToken: data.accessToken, refreshToken: data.refreshToken });
      return { phone: data.phone, user };
    }
    return { phone: data.phone, user: null };
  },

  /** Sends a login/confirmation code. The response is identical whether or not the phone is registered. */
  async requestOtp(phone: string): Promise<void> {
    await api.post("/auth/otp/request", { phone }, { skipAuth: true });
  },

  /** Confirms the phone (sign-up) or signs in (passwordless). */
  async verifyOtp(phone: string, code: string): Promise<User> {
    const data = await api.post<AuthResponse>("/auth/otp/verify", { phone, code }, { skipAuth: true });
    return handleAuthResponse(data);
  },

  /** Forgot password, step 1: sends a code to the phone (same response whether or not it is registered). */
  async forgotPassword(phone: string): Promise<void> {
    await api.post("/auth/password/forgot", { phone }, { skipAuth: true });
  },

  /** Step 2: set a new password with the code; signs out other devices and signs this one in. */
  async resetPassword(phone: string, code: string, newPassword: string): Promise<User> {
    const data = await api.post<AuthResponse>("/auth/password/reset", { phone, code, newPassword }, { skipAuth: true });
    return handleAuthResponse(data);
  },

  async logout(): Promise<void> {
    try {
      await api.post("/auth/logout", { refreshToken: getRefreshToken() ?? undefined });
    } catch {
      // Best-effort server logout
    }
    clearTokens();
    setAuthSession(null);
    mockStore.reset();
    await syncPublicData(); // the anonymous catalogue view must be reloaded after the store is cleared
  },
};
