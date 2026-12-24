"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { useAsync } from "@/hooks/use-async";
import { paymentService } from "@/services/payment.service";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime, formatInr } from "@/lib/format";
import type { Refund, RefundStatus } from "@/types";

const FILTERS: { key: "all" | RefundStatus; label: string }[] = [
  { key: "all", label: "All" },
  { key: "requested", label: "Awaiting approval" },
  { key: "approved", label: "Approved, to send" },
  { key: "processed", label: "Sent" },
  { key: "rejected", label: "Declined" },
];

/**
 * Refunds list shared by both portals.
 *  admin: approve / decline requested refunds (with a note), and may record a refund as sent.
 *  merchant: sees only their shop's refunds and records the money sent back once approved.
 */
export function RefundsTable({ role }: { role: "admin" | "merchant" }) {
  const { data, loading, error, setData } = useAsync(() => paymentService.getRefunds(), []);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>(role === "admin" ? "requested" : "approved");
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  async function run(id: string, fn: () => Promise<Refund[]>, done: string) {
    setBusyId(id);
    try {
      setData(await fn());
      setInputs((m) => ({ ...m, [id]: "" }));
      toast.success(done);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  }

  const refunds = (data ?? []).filter((r) => filter === "all" || r.status === filter);
  const orderHref = (id: string) => (role === "admin" ? `/admin/orders/${id}` : `/merchant/orders/${id}`);

  return (
    <Card className="p-4">
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Button key={f.key} size="sm" variant={filter === f.key ? "default" : "outline"} onClick={() => setFilter(f.key)}>
            {f.label} ({(data ?? []).filter((r) => f.key === "all" || r.status === f.key).length})
          </Button>
        ))}
      </div>
      <div className="mt-4 overflow-x-auto">
        {loading && !data ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Loading refunds…</p>
        ) : error ? (
          <p className="py-8 text-center text-sm text-destructive">{error}</p>
        ) : refunds.length === 0 ? (
          <div className="py-10"><EmptyState title="No refunds here" description="Refunds appear when a paid order is cancelled or a dispute is raised." /></div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Order</TableHead>
                <TableHead>Customer</TableHead>
                {role === "admin" ? <TableHead>Shop</TableHead> : null}
                <TableHead>Amount</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="min-w-[260px] text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {refunds.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <Link href={orderHref(r.orderId)} className="font-mono text-xs text-primary hover:underline">{r.orderNumber}</Link>
                    <p className="text-[11px] text-muted-foreground">{formatDateTime(r.createdAt)}</p>
                  </TableCell>
                  <TableCell className="text-sm">{r.customerName}</TableCell>
                  {role === "admin" ? <TableCell className="text-xs text-muted-foreground">{r.shopName}</TableCell> : null}
                  <TableCell className="font-semibold">{formatInr(r.amount)}</TableCell>
                  <TableCell className="max-w-[220px] text-xs text-muted-foreground">
                    {r.reason}
                    {r.paymentReference ? <span className="block font-mono">Paid ref {r.paymentReference}</span> : null}
                    {r.decisionNote ? <span className="block">Note: {r.decisionNote}</span> : null}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={r.status} />
                    {r.refundRef ? <p className="mt-1 font-mono text-[11px]">Ref {r.refundRef}</p> : null}
                  </TableCell>
                  <TableCell className="text-right">
                    {role === "admin" && r.status === "requested" ? (
                      <div className="flex justify-end gap-2">
                        <Input className="h-8 max-w-[150px]" placeholder="Note (optional)" value={inputs[r.id] ?? ""} onChange={(e) => setInputs((m) => ({ ...m, [r.id]: e.target.value }))} />
                        <Button size="sm" variant="outline" className="h-8 text-destructive" disabled={busyId === r.id}
                          onClick={() => void run(r.id, () => paymentService.decideRefund(r.id, "rejected", inputs[r.id]), "Refund declined")}>Decline</Button>
                        <Button size="sm" className="h-8" disabled={busyId === r.id}
                          onClick={() => void run(r.id, () => paymentService.decideRefund(r.id, "approved", inputs[r.id]), "Refund approved; the shop will send it")}>Approve</Button>
                      </div>
                    ) : r.status === "approved" ? (
                      <div className="flex justify-end gap-2">
                        <Input className="h-8 max-w-[160px]" placeholder="Refund reference" value={inputs[r.id] ?? ""} onChange={(e) => setInputs((m) => ({ ...m, [r.id]: e.target.value }))} />
                        <Button size="sm" className="h-8" disabled={busyId === r.id || !/^[A-Za-z0-9-]{6,50}$/.test((inputs[r.id] ?? "").trim())}
                          onClick={() => void run(r.id, () => paymentService.markRefundProcessed(r.id, (inputs[r.id] ?? "").trim()), "Refund recorded as sent")}>Mark sent</Button>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">{r.processedAt ? `Sent ${formatDateTime(r.processedAt)}` : r.decidedAt ? `Decided ${formatDateTime(r.decidedAt)}` : "—"}</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </Card>
  );
}
