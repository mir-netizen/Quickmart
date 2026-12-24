"use client";

import { useAsync } from "@/hooks/use-async";
import { adminService } from "@/services/admin.service";
import { PageHeader } from "@/components/ops/ops-shell";
import { MetricCard } from "@/components/shared/metric-card";
import { AreaTrend, BarTrend } from "@/components/shared/charts";
import { EmptyState } from "@/components/shared/empty-state";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatInr } from "@/lib/format";
import { TrendingUp, ShoppingBag, Store, Award } from "lucide-react";

/** Platform analytics. Every number is aggregated from real orders by the server. */
export default function AdminAnalyticsPage() {
  const { data: a, loading, error } = useAsync(() => adminService.getAnalytics(), []);
  const series = a?.last7Days ?? [];
  const noSales = a ? series.every((d) => d.orders === 0) : false;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description="Sales, orders, shops and products across the platform. Cancelled and rejected orders are excluded."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Analytics" }]}
      />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Total order value (GMV)" value={a ? formatInr(a.gmv) : "—"} hint={a ? `${a.totalOrders} orders` : ""} icon={<TrendingUp className="h-5 w-5 text-primary" />} />
        <MetricCard label="Delivered orders" value={a ? a.deliveredOrders : "—"} hint={a ? `${formatInr(a.deliveredRevenue)} delivered` : ""} icon={<ShoppingBag className="h-5 w-5" />} />
        <MetricCard label="Average order value" value={a ? formatInr(a.averageOrderValue) : "—"} hint="GMV ÷ orders" icon={<Award className="h-5 w-5 text-amber-600" />} />
        <MetricCard label="Shops & customers" value={a ? `${a.activeShops} / ${a.customers}` : "—"} hint={a ? `${a.pendingShops} shop(s) awaiting approval` : ""} icon={<Store className="h-5 w-5 text-emerald-700" />} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="font-display text-base font-semibold">Order value, last 7 days</h2>
          <p className="text-xs text-muted-foreground">Per day, in ₹</p>
          <div className="mt-6">{noSales ? <p className="py-10 text-center text-sm text-muted-foreground">No orders in the last 7 days.</p> : <AreaTrend data={series} dataKey="revenue" color="hsl(var(--primary))" />}</div>
        </Card>
        <Card className="p-6">
          <h2 className="font-display text-base font-semibold">Orders, last 7 days</h2>
          <p className="text-xs text-muted-foreground">Orders placed per day</p>
          <div className="mt-6">{noSales ? <p className="py-10 text-center text-sm text-muted-foreground">No orders in the last 7 days.</p> : <BarTrend data={series} dataKey="orders" color="hsl(var(--primary))" />}</div>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <h3 className="font-display text-base font-semibold">Top shops</h3>
          <p className="text-xs text-muted-foreground">By total order value</p>
          <div className="mt-4">
            {loading && !a ? <p className="text-sm text-muted-foreground">Loading…</p> : !a?.topShops.length ? <EmptyState title="No orders yet" description="Shops appear here once they receive orders." /> : (
              <Table>
                <TableHeader><TableRow><TableHead>Shop</TableHead><TableHead>Orders</TableHead><TableHead>Rating</TableHead><TableHead className="text-right">Order value</TableHead></TableRow></TableHeader>
                <TableBody>
                  {a.topShops.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="text-sm font-medium">{s.name}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{s.orders}</TableCell>
                      <TableCell className="text-xs font-semibold">{s.rating > 0 ? `★ ${s.rating.toFixed(1)}` : "—"}</TableCell>
                      <TableCell className="text-right text-sm font-semibold">{formatInr(s.revenue)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </Card>
        <Card className="p-6">
          <h3 className="font-display text-base font-semibold">Top products</h3>
          <p className="text-xs text-muted-foreground">By units sold</p>
          <div className="mt-4">
            {loading && !a ? <p className="text-sm text-muted-foreground">Loading…</p> : !a?.topProducts.length ? <EmptyState title="No sales yet" description="Products appear here once they are ordered." /> : (
              <Table>
                <TableHeader><TableRow><TableHead>Product</TableHead><TableHead>Brand</TableHead><TableHead>Units</TableHead><TableHead className="text-right">Value</TableHead></TableRow></TableHeader>
                <TableBody>
                  {a.topProducts.map((p) => (
                    <TableRow key={p.productId}>
                      <TableCell className="text-sm font-medium">{p.name}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{p.brand || "—"}</TableCell>
                      <TableCell className="text-xs font-semibold">{p.units}</TableCell>
                      <TableCell className="text-right text-sm font-semibold">{formatInr(p.revenue)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
