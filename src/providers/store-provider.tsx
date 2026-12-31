"use client";

import { useEffect, useState } from "react";
import { RealtimeBridge } from "@/providers/realtime-bridge";
import { getAuthSession, mockStore, setAuthSession } from "@/services/mock/store";
import { hasTokens, AUTH_LOST_EVENT } from "@/lib/api-client";
import { syncPublicData, syncUserData, syncAllShops, syncAdminUsers } from "@/services/sync";

/**
 * Wraps the app and ensures the reactive store is populated from the
 * backend before any page component reads from it.
 */
export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      // 1. Load public data (categories, shops, products, listings)
      await syncPublicData();

      // 2. If user is already logged in (token in localStorage), load user data
      if (hasTokens()) {
        const session = getAuthSession();
        await syncUserData();
        // Admin/merchant get extra data
        if (session?.role === "admin") {
          await Promise.all([syncAllShops(), syncAdminUsers()]);
        }
      }

      setReady(true);
    })();
  }, []);

  // A refresh failure or revoked session anywhere in the app signs the user out of the UI too.
  useEffect(() => {
    const onAuthLost = () => {
      setAuthSession(null);
      mockStore.set({ cart: { shopId: null, items: [], couponCode: null }, orders: [], addresses: [], payments: [], refunds: [] });
    };
    window.addEventListener(AUTH_LOST_EVENT, onAuthLost);
    return () => window.removeEventListener(AUTH_LOST_EVENT, onAuthLost);
  }, []);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-sm text-muted-foreground">Loading OneClick…</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <RealtimeBridge />
      {children}
    </>
  );
}
