"use client";

import { ShieldCheck, Sliders } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useAsync } from "@/hooks/use-async";
import { api } from "@/lib/api-client";
import { PageHeader } from "@/components/ops/ops-shell";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AccountSecurity } from "@/components/shared/account-security";
import { formatInr } from "@/lib/format";

interface PlatformSettings {
  platformFeePercent: number; deliveryFee: number; maxCartItemQuantity: number; upiPaymentWindowMinutes: number;
  enforceShopHours: boolean; shopDocumentsRequired: boolean; lowStockThresholdDefault: number;
}

export default function AdminSettingsPage() {
  const { user } = useAuth();
  const { data: cfg } = useAsync(() => api.get<PlatformSettings>("/admin/settings"), []);

  const rules: [string, string][] = cfg ? [
    ["Platform fee", cfg.platformFeePercent > 0 ? `${cfg.platformFeePercent}% of each order` : "None"],
    ["Delivery fee", formatInr(cfg.deliveryFee)],
    ["UPI payment window", `${cfg.upiPaymentWindowMinutes} minutes (unpaid orders are cancelled after this)`],
    ["Max quantity per item in a cart", String(cfg.maxCartItemQuantity)],
    ["Orders only during shop hours", cfg.enforceShopHours ? "Yes" : "No"],
    ["Verified documents required before approval", cfg.shopDocumentsRequired ? "Yes" : "No (demo mode)"],
    ["Default low-stock warning", `${cfg.lowStockThresholdDefault} units`],
  ] : [];

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Your administrator account and the platform's current rules." crumbs={[{ label: "Admin", href: "/admin" }, { label: "Settings" }]} />

      <div className="grid max-w-3xl gap-6">
        <Card className="p-6">
          <div className="flex items-center gap-3 border-b pb-4">
            <div className="rounded-xl bg-muted p-2.5 text-primary"><ShieldCheck className="h-5 w-5" /></div>
            <div>
              <h2 className="font-display text-base font-semibold">Administrator</h2>
              <p className="text-xs text-muted-foreground">You are signed in with full platform access</p>
            </div>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="admin-name">Name</Label><Input id="admin-name" value={user?.name ?? ""} disabled className="bg-muted opacity-80" /></div>
            <div className="space-y-1.5"><Label htmlFor="admin-phone">Phone</Label><Input id="admin-phone" value={user?.phone ?? ""} disabled className="bg-muted opacity-80" /></div>
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex items-center gap-3 border-b pb-4">
            <div className="rounded-xl bg-muted p-2.5 text-primary"><Sliders className="h-5 w-5" /></div>
            <div>
              <h2 className="font-display text-base font-semibold">Platform rules</h2>
              <p className="text-xs text-muted-foreground">Currently in force. They are set in the server configuration, not on this page.</p>
            </div>
          </div>
          <dl className="mt-4 space-y-2 text-sm">
            {cfg ? rules.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-b pb-2 last:border-0">
                <dt className="text-muted-foreground">{k}</dt><dd className="text-right font-medium">{v}</dd>
              </div>
            )) : <p className="text-muted-foreground">Loading…</p>}
          </dl>
        </Card>

        <AccountSecurity allowDelete={false} />
      </div>
    </div>
  );
}
