"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { authService } from "@/services/auth.service";
import { getAuthSession } from "@/services/mock/store";
import { useStoreSnapshot } from "@/hooks/use-async";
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

  /**
   * Step 1 of sign-up: creates the account and sends a code; follow with verifyOtp().
   * Returns signedIn: true when no phone verification is needed (feedback pilot): the user is already redirected.
   */
  async function register(input: { name: string; phone: string; email?: string; password: string; accountType?: "customer" | "merchant" }) {
    const result = await authService.register(input);
    if (result.user) {
      toast.success(`Welcome, ${result.user.name.split(" ")[0]}`);
      redirectForRole(result.user.role);
      return { phone: result.phone, signedIn: true };
    }
    return { phone: result.phone, signedIn: false };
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

