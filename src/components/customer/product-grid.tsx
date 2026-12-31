"use client";

import { useEffect, useState } from "react";
import { productService } from "@/services/product.service";
import { ProductCard } from "@/components/customer/product-card";
import { EmptyState } from "@/components/shared/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import type { BrowseItem } from "@/types";

type Filters = { shopId?: string; categoryId?: string; query?: string };

/** Products on sale, loaded one page at a time from the server ("Load more"). */
export function ProductGrid({
  filters, pageSize = 24, empty, showShop = false, limitTo,
}: {
  filters: Filters;
  pageSize?: number;
  empty?: { title: string; description: string; action?: { label: string; href: string } };
  /** Show which shop sells each product (category/search pages span several shops). */
  showShop?: boolean;
  /** Fetch a single page of this size and hide "Load more" (e.g. a home-page strip). */
  limitTo?: number;
}) {
  const [items, setItems] = useState<BrowseItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(filters);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    productService
      .browse({ ...filters, page: 1, limit: limitTo ?? pageSize })
      .then((r) => {
        if (cancelled) return;
        setItems(r.items);
        setPage(1);
        setHasMore(!limitTo && r.hasMore);
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "Could not load products"))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, pageSize, limitTo]);

  async function loadMore() {
    setLoading(true);
    try {
      const r = await productService.browse({ ...filters, page: page + 1, limit: pageSize });
      setItems((prev) => [...prev, ...r.items]);
      setPage(page + 1);
      setHasMore(r.hasMore);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load more products");
    } finally {
      setLoading(false);
    }
  }

  if (error && !items.length) return <p className="py-6 text-sm text-destructive">{error}</p>;
  if (loading && !items.length) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-busy="true" aria-label="Loading products">
        {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-64" />)}
      </div>
    );
  }
  if (!items.length) {
    return empty ? <EmptyState className="mt-4" {...empty} /> : <p className="py-6 text-sm text-muted-foreground">No products yet.</p>;
  }

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {items.map(({ listing, product, shop }) => (
          <ProductCard key={listing.id} listing={listing} product={product} shopName={showShop ? shop.name : undefined} />
        ))}
      </div>
      {hasMore ? (
        <div className="mt-6 text-center">
          <Button variant="outline" disabled={loading} onClick={() => void loadMore()}>{loading ? "Loading..." : "Load more"}</Button>
        </div>
      ) : null}
    </div>
  );
}
