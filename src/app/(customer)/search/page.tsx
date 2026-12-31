"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ProductGrid } from "@/components/customer/product-grid";
import { ShopCard } from "@/components/customer/shop-card";
import { EmptyState } from "@/components/shared/empty-state";
import { useStoreSnapshot } from "@/hooks/use-async";

function SearchResults() {
  const q = (useSearchParams().get("q") ?? "").trim();
  const store = useStoreSnapshot();
  if (!q) return <EmptyState title="Search OneClick" description="Try milk, bread, or a shop name." />;

  const lower = q.toLowerCase();
  const shops = store.shops.filter((shop) => shop.status === "active" && shop.name.toLowerCase().includes(lower));

  return (
    <div className="space-y-8">
      <p className="text-muted-foreground">Results for “{q}”</p>
      <section>
        <h2 className="font-display text-xl font-semibold">Shops</h2>
        {shops.length ? (
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {shops.map((shop) => <ShopCard key={shop.id} shop={shop} />)}
          </div>
        ) : <p className="mt-2 text-sm text-muted-foreground">No shops matched.</p>}
      </section>
      <section>
        <h2 className="mb-3 font-display text-xl font-semibold">Products</h2>
        <ProductGrid filters={{ query: q }} showShop empty={{ title: "No products matched", description: "Try a different word." }} />
      </section>
    </div>
  );
}

export default function CustomerSearchPage() {
  return (
    <div className="page-wrap py-8">
      <h1 className="mb-6 font-display text-3xl font-semibold">Search</h1>
      <Suspense>
        <SearchResults />
      </Suspense>
    </div>
  );
}
