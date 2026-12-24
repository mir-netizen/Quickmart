"use client";

import { PageHeader } from "@/components/ops/ops-shell";
import { RefundsTable } from "@/components/shared/refunds-table";

export default function AdminRefundsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Refunds"
        description="Approve or decline refund requests. Customers pay shops directly, so once approved the shop sends the money back and records the reference."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Refunds" }]}
      />
      <RefundsTable role="admin" />
    </div>
  );
}
