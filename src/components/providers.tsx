"use client";

import { Toaster } from "sonner";
import { StoreProvider } from "@/providers/store-provider";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <StoreProvider>
      {children}
      <Toaster richColors position="bottom-right" duration={1000} />
    </StoreProvider>
  );
}
