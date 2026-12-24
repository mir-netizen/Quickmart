"use client";

import { PageHeader } from "@/components/ops/ops-shell";
import { RefundsTable } from "@/components/shared/refunds-table";

export default function MerchantRefundsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Refunds"
        description="Refunds approved by the platform must be sent back to the customer from your UPI account. Record the reference once sent."
        crumbs={[{ label: "Merchant", href: "/merchant" }, { label: "Refunds" }]}
      />
      <RefundsTable role="merchant" />
    </div>
  );
}
