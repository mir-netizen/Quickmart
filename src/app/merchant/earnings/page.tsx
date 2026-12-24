"use client";

import Link from "next/link";
import { IndianRupee, TrendingUp, Percent, RotateCcw } from "lucide-react";
import { useAsync } from "@/hooks/use-async";
import { merchantService } from "@/services/merchant.service";
import { PageHeader } from "@/components/ops/ops-shell";
import { MetricCard } from "@/components/shared/metric-card";
import { AreaTrend } from "@/components/shared/charts";
import { EmptyState } from "@/components/shared/empty-state";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime, formatInr } from "@/lib/format";

export default function MerchantEarningsPage() {
  const { data, loading, error } = useAsync(() => merchantService.getEarnings(), []);
  const feeLabel = data ? (data.feeRate > 0 ? `${(data.feeRate * 100).toFixed(1).replace(/\.0$/, "")}% of each order` : "No platform fee currently") : "";
  const noSales = (data?.last7Days ?? []).every((d) => d.net === 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Earnings"
        description="Completed (delivered) orders, platform fees and refunds you have sent back."
        crumbs={[{ label: "Merchant", href: "/merchant" }, { label: "Earnings" }]}
      />

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Delivered Sales" value={data ? formatInr(data.totalRevenue) : "—"} hint="All delivered orders" icon={<IndianRupee className="h-5 w-5" />} />
        <MetricCard label="Platform Fees" value={data ? formatInr(data.platformFees) : "—"} hint={feeLabel} icon={<Percent className="h-5 w-5" />} />
        <MetricCard label="Refunds Sent" value={data ? formatInr(data.refunds) : "—"} hint="Money returned to customers" icon={<RotateCcw className="h-5 w-5 text-destructive" />} />
        <MetricCard label="Net Earnings" value={data ? formatInr(data.netEarnings) : "—"} hint="Sales − fees − refunds" icon={<TrendingUp className="h-5 w-5 text-emerald-700" />} />
      </div>

      <Card className="p-6">
        <h2 className="font-display text-lg font-semibold">Net earnings, last 7 days</h2>
        <p className="text-xs text-muted-foreground">Delivered orders per day, after platform fees</p>
        <div className="mt-6">
          {data && noSales ? (
            <p className="py-10 text-center text-sm text-muted-foreground">No delivered orders in the last 7 days yet.</p>
          ) : (
            <AreaTrend data={data?.last7Days ?? []} dataKey="net" color="hsl(var(--primary))" />
          )}
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="font-display text-lg font-semibold">Recent settlements</h2>
        <p className="text-xs text-muted-foreground">Delivered orders, newest first</p>
        <div className="mt-4">
          {loading && !data ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
          ) : !data || data.settlements.length === 0 ? (
            <div className="py-8"><EmptyState title="No completed orders yet" description="Delivered orders will appear here." /></div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Date & time</TableHead>
                  <TableHead>Order value</TableHead>
                  <TableHead>Platform fee</TableHead>
                  <TableHead>Refunds</TableHead>
                  <TableHead className="text-right">Net</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.settlements.map((tx) => (
                  <TableRow key={tx.orderId}>
                    <TableCell><Link href={`/merchant/orders/${tx.orderId}`} className="font-mono font-medium text-primary hover:underline">{tx.orderNumber}</Link></TableCell>
                    <TableCell className="text-xs text-muted-foreground">{formatDateTime(tx.createdAt)}</TableCell>
                    <TableCell className="text-sm font-medium">{formatInr(tx.gross)}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{tx.fee > 0 ? `− ${formatInr(tx.fee)}` : "—"}</TableCell>
                    <TableCell className="text-xs text-destructive">{tx.refund > 0 ? `− ${formatInr(tx.refund)}` : "—"}</TableCell>
                    <TableCell className="text-right text-sm font-semibold text-emerald-700">{formatInr(tx.net)}</TableCell>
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
