"use client";

import { UserCheck } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useStoreSnapshot } from "@/hooks/use-async";
import { PageHeader } from "@/components/ops/ops-shell";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { AccountSecurity } from "@/components/shared/account-security";
import { CloseAccountRequest } from "@/components/shared/close-account-request";

export default function MerchantSettingsPage() {
  const { user } = useAuth();
  const store = useStoreSnapshot();
  const shopId = user?.shopId ?? "";
  const shop = store.shops.find((s) => s.id === shopId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Store Settings"
        description="Your account, sign-in details, and closing your account."
        crumbs={[{ label: "Merchant", href: "/merchant" }, { label: "Settings" }]}
      />

      <div className="grid gap-6 max-w-3xl">
        {/* Merchant Operator Profile */}
        <Card className="p-6">
          <div className="flex items-center gap-3 border-b pb-4">
            <div className="rounded-xl bg-muted p-2.5 text-primary">
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold">Operator Account</h2>
              <p className="text-xs text-muted-foreground">Authorized shopkeeper credentials for {shop?.name}</p>
            </div>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Merchant Name</Label>
              <Input value={user?.name ?? ""} disabled className="bg-muted opacity-80" />
            </div>
            <div className="space-y-1.5">
              <Label>Email</Label>
              <Input value={user?.email ?? ""} disabled className="bg-muted opacity-80" />
            </div>
            <div className="space-y-1.5">
              <Label>Phone</Label>
              <Input value={user?.phone ?? ""} disabled className="bg-muted opacity-80" />
            </div>
            <div className="space-y-1.5">
              <Label>Shop</Label>
              <Input value={shop?.name ?? ""} disabled className="bg-muted opacity-80" />
            </div>
          </div>
        </Card>


        <AccountSecurity allowDelete={false} />
        <CloseAccountRequest />

      </div>
    </div>
  );
}
