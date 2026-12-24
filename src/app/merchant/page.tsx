"use client";

import Link from "next/link";
import { ShoppingBag, TrendingUp, Clock, AlertTriangle, ArrowRight } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useAsync, useStoreSnapshot } from "@/hooks/use-async";
import { merchantService } from "@/services/merchant.service";
import { PageHeader } from "@/components/ops/ops-shell";
import { MetricCard } from "@/components/shared/metric-card";
import { AreaTrend } from "@/components/shared/charts";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime, formatInr } from "@/lib/format";

const SHOP_STATE: Record<string, string> = {
  active: "Approved",
  draft: "Not submitted yet",
  pending: "Under review",
  rejected: "Needs changes",
  suspended: "Suspended",
};

export default function MerchantDashboardPage() {
  const { user } = useAuth();
  const store = useStoreSnapshot();
  const shopId = user?.shopId ?? "";
  const shop = store.shops.find((s) => s.id === shopId);

  // Real figures from the server; refreshed whenever the order list changes.
  const { data: stats } = useAsync(() => merchantService.getDashboard(), [shopId, store.orders.length, store.orders.filter((o) => o.status === "placed").length]);

  const shopOrders = store.orders.filter((order) => order.shopId === shopId);
  const listings = store.listings.filter((listing) => listing.shopId === shopId);
  const lowStockListings = listings.filter((l) => l.status !== "disabled" && l.stock - l.reserved <= l.lowStockThreshold);
  const noSales = (stats?.last7Days ?? []).every((d) => d.revenue === 0);

  const status = shop ? (shop.status === "active" ? (shop.isOpen ? "Open for orders" : "Closed right now") : SHOP_STATE[shop.status]) : "";

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${shop?.name ?? "your shop"}`}
        description={shop ? `${shop.city} · ${status}` : undefined}
        actions={
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/merchant/products/new">Add Product</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/merchant/orders">View Orders</Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Today's Orders"
          value={stats ? stats.todayOrders : "—"}
          hint="Placed today (excluding cancelled)"
          icon={<ShoppingBag className="h-5 w-5" />}
        />
        <MetricCard
          label="Today's Sales"
          value={stats ? formatInr(stats.todayRevenue) : "—"}
          hint="Order value placed today"
          icon={<TrendingUp className="h-5 w-5" />}
        />
        <MetricCard
          label="Waiting for you"
          value={stats ? stats.pendingOrders : "—"}
          hint={stats && stats.pendingOrders > 0 ? "New orders to accept" : "Nothing waiting"}
          icon={<Clock className="h-5 w-5" />}
        />
        <MetricCard
          label="Low Stock Items"
          value={lowStockListings.length}
          hint={listings.length === 0 ? "No products yet" : lowStockListings.length > 0 ? "Restock soon" : "Stock healthy"}
          icon={<AlertTriangle className="h-5 w-5 text-amber-600" />}
        />
      </div>

      <Card className="p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold">Sales, last 7 days</h2>
            <p className="text-xs text-muted-foreground">Order value per day (cancelled and rejected orders excluded)</p>
          </div>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/merchant/earnings" className="gap-1 text-xs">
              Earnings details <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
        <div className="mt-6">
          {stats && noSales ? (
            <p className="py-10 text-center text-sm text-muted-foreground">No sales in the last 7 days yet.</p>
          ) : (
            <AreaTrend data={stats?.last7Days ?? []} dataKey="revenue" color="hsl(var(--primary))" />
          )}
        </div>
      </Card>

      <Card className="p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold">Recent Orders</h2>
            <p className="text-xs text-muted-foreground">Incoming and processing customer orders</p>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link href="/merchant/orders">See All Orders</Link>
          </Button>
        </div>

        <div className="mt-4">
          {shopOrders.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No orders received yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Items</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Time</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shopOrders.slice(0, 6).map((order) => {
                  const customer = store.users.find((u) => u.id === order.customerId);
                  return (
                    <TableRow key={order.id}>
                      <TableCell className="font-mono font-medium">{order.orderNumber}</TableCell>
                      <TableCell>{customer?.name ?? "Customer"}</TableCell>
                      <TableCell>{order.items.reduce((s, i) => s + i.quantity, 0)} items</TableCell>
                      <TableCell className="font-semibold">{formatInr(order.total)}</TableCell>
                      <TableCell><StatusBadge status={order.status} /></TableCell>
                      <TableCell className="text-xs text-muted-foreground">{formatDateTime(order.createdAt)}</TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" asChild>
                          <Link href={`/merchant/orders/${order.id}`}>View</Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>
      </Card>
    </div>
  );
}
