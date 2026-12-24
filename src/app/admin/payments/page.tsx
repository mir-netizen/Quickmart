"use client";

import { useState } from "react";
import Link from "next/link";
import { useAsync, useStoreSnapshot } from "@/hooks/use-async";
import { paymentService } from "@/services/payment.service";
import { PageHeader } from "@/components/ops/ops-shell";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime, formatInr } from "@/lib/format";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "submitted", label: "Awaiting shop confirmation" },
  { key: "pending", label: "Not paid yet" },
  { key: "paid", label: "Paid" },
  { key: "refunded", label: "Refunded" },
  { key: "cancelled", label: "Cancelled" },
] as const;

export default function AdminPaymentsPage() {
  const store = useStoreSnapshot();
  const { data, loading, error } = useAsync(() => paymentService.getPayments(), []);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("all");
  const [search, setSearch] = useState("");

  const q = search.trim().toLowerCase();
  const rows = (data ?? [])
    .filter((p) => filter === "all" || p.status === filter)
    .filter((p) => {
      if (!q) return true;
      const customer = store.users.find((u) => u.id === p.customerId)?.name ?? "";
      const shop = store.shops.find((s) => s.id === p.shopId)?.name ?? "";
      return [p.orderNumber, p.payerRef, customer, shop].some((v) => v.toLowerCase().includes(q));
    });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments"
        description="Every order payment. UPI goes directly to the shop; it counts as paid only after the shop (or an admin) confirms the money arrived. Open an order to confirm or override."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Payments" }]}
      />
      <Card className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <Button key={f.key} size="sm" variant={filter === f.key ? "default" : "outline"} onClick={() => setFilter(f.key)}>
                {f.label} ({(data ?? []).filter((p) => f.key === "all" || p.status === f.key).length})
              </Button>
            ))}
          </div>
          <Input className="lg:w-64" placeholder="Search order, UPI ref, customer, shop" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="mt-4 overflow-x-auto">
          {loading && !data ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Loading payments…</p>
          ) : error ? (
            <p className="py-8 text-center text-sm text-destructive">{error}</p>
          ) : rows.length === 0 ? (
            <div className="py-10"><EmptyState title="No payments found" description="No payments match this filter." /></div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Shop</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead>UPI reference</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Updated</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <Link href={`/admin/orders/${p.orderId}`} className="font-mono text-xs text-primary hover:underline">{p.orderNumber}</Link>
                    </TableCell>
                    <TableCell className="text-sm">{store.users.find((u) => u.id === p.customerId)?.name ?? "Customer"}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{store.shops.find((s) => s.id === p.shopId)?.name ?? "Shop"}</TableCell>
                    <TableCell className="font-semibold">{formatInr(p.amount)}</TableCell>
                    <TableCell><span className="rounded bg-muted px-2 py-0.5 text-xs font-medium uppercase">{p.method}</span></TableCell>
                    <TableCell className="font-mono text-xs">{p.payerRef || "—"}</TableCell>
                    <TableCell><StatusBadge status={p.status} /></TableCell>
                    <TableCell className="text-right text-xs text-muted-foreground">{formatDateTime(p.verifiedAt ?? p.submittedAt ?? p.createdAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </Card>
    </div>
  );
}
