"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { authService } from "@/services/auth.service";
import { getAuthSession, mockStore } from "@/services/mock/store";
import { useStoreSnapshot } from "@/hooks/use-async";
import { clearTokens } from "@/lib/api-client";
import { syncPublicData } from "@/services/sync";
import type { UserRole } from "@/types";

export function useAuth() {
  const snapshot = useStoreSnapshot();
  const session = typeof window === "undefined" ? null : getAuthSession();
  const user = session ? snapshot.users.find((item) => item.id === session.userId) ?? null : null;
  const router = useRouter();

  function redirectForRole(role: UserRole) {
    if (role === "admin") router.push("/admin");
    else if (role === "merchant") router.push("/merchant");
    else router.push("/");
  }

  /** Phone or email + password. */
  async function login(identifier: string, password: string) {
    const next = await authService.login(identifier, password);
    toast.success(`Welcome back, ${next.name.split(" ")[0]}`);
    redirectForRole(next.role);
  }

  /** Step 1 of sign-up: creates the account and sends a code. Follow with verifyOtp(). */
  async function register(input: { name: string; phone: string; email?: string; password: string; accountType?: "customer" | "merchant" }) {
    return authService.register(input);
  }

  async function requestOtp(phone: string) {
    await authService.requestOtp(phone);
  }

  /** Confirms a code (sign-up or passwordless login) and signs the user in. */
  async function verifyOtp(phone: string, code: string) {
    const next = await authService.verifyOtp(phone, code);
    toast.success(`Welcome, ${next.name.split(" ")[0]}`);
    redirectForRole(next.role);
  }

  async function logout() {
    await authService.logout();
    toast.message("Signed out");
    router.push("/login");
  }

  return { user, session, login, register, requestOtp, verifyOtp, logout, redirectForRole };
}

export function useResetDemo() {
  return async () => {
    clearTokens();
    mockStore.reset();
    await syncPublicData();
    toast.success("Demo data reloaded from server");
  };
}
