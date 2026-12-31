"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { useStoreSnapshot } from "@/hooks/use-async";
import { productService } from "@/services/product.service";
import { PageHeader } from "@/components/ops/ops-shell";
import { EmptyState } from "@/components/shared/empty-state";
import { ImageWithFallback } from "@/components/shared/image-fallback";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatInr } from "@/lib/format";
import type { CatalogProduct, Page } from "@/types";

type Row = CatalogProduct & { ownerShopName: string | null };
const PAGE_SIZE = 50;

/** Every product on the platform (all shops), one page at a time, for moderation. */
export default function AdminProductsPage() {
  const store = useStoreSnapshot();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<Row> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Search runs shortly after typing stops.
  useEffect(() => {
    const t = setTimeout(() => { setSearch(query.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    productService
      .getProducts({ query: search, categoryId: category === "all" ? undefined : category, includeInactive: true, page, limit: PAGE_SIZE })
      .then((r) => { if (!cancelled) { setData(r); setError(null); } })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "Could not load products"))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [search, category, page]);

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Products"
        description="All products added by shops. Open one to review it or hide it from customers."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Products" }]}
      />
      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Search products" placeholder="Search name or brand..." className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div className="w-52">
            <Select value={category} onValueChange={(v) => { setCategory(v); setPage(1); }}>
              <SelectTrigger aria-label="Category"><SelectValue placeholder="Category" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All categories</SelectItem>
                {store.categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="mt-6 overflow-x-auto">
          {error ? <p className="py-8 text-center text-sm text-destructive">{error}</p>
          : loading && !data ? <p className="py-8 text-center text-sm text-muted-foreground">Loading products…</p>
          : !data?.items.length ? (
            <div className="py-12"><EmptyState title="No products" description={search || category !== "all" ? "Try a different search or category." : "Products appear here as shops add them."} /></div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead>Shop</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Price</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <ImageWithFallback src={p.image} alt="" className="h-11 w-11 rounded-xl border object-cover" />
                        <div>
                          <p className="text-sm font-semibold">{p.name}</p>
                          <p className="text-xs text-muted-foreground">{p.brand} · {p.unit}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">{p.ownerShopName ?? "Platform catalogue"}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{store.categories.find((c) => c.id === p.categoryId)?.name ?? "—"}</TableCell>
                    <TableCell className="text-sm font-semibold">{formatInr(p.mrp)}</TableCell>
                    <TableCell>
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${p.active ? "bg-emerald-100 text-emerald-800" : "bg-muted text-muted-foreground"}`}>
                        {p.active ? "Visible" : "Hidden"}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" asChild><Link href={`/admin/products/${p.id}`}>Review</Link></Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
        {data && data.total > PAGE_SIZE ? (
          <div className="mt-4 flex items-center justify-between text-sm">
            <span className="text-muted-foreground">{data.total} products · page {page} of {pages}</span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>Previous</Button>
              <Button size="sm" variant="outline" disabled={!data.hasMore || loading} onClick={() => setPage(page + 1)}>Next</Button>
            </div>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
