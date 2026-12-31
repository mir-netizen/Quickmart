"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Clock, Star } from "lucide-react";
import { ProductGrid } from "@/components/customer/product-grid";
import { ErrorState } from "@/components/shared/error-state";
import { ImageWithFallback } from "@/components/shared/image-fallback";
import { ShopReviews } from "@/components/shared/reviews";
import { useStoreSnapshot } from "@/hooks/use-async";
import { cn } from "@/lib/utils";

export default function CustomerShopDetailPage() {
  const { shopId } = useParams<{ shopId: string }>();
  const categoryId = useSearchParams().get("category") ?? undefined;
  const store = useStoreSnapshot();
  const shop = store.shops.find((item) => item.id === shopId);

  if (!shop) return <div className="page-wrap py-10"><ErrorState message="We couldn't find that shop." /></div>;

  return (
    <div>
      <div className="relative h-48 md:h-64">
        <ImageWithFallback src={shop.banner || shop.image} alt="" kind="shop" className="h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-black/10" />
        <div className="page-wrap absolute inset-x-0 bottom-0 pb-5 text-white">
          <h1 className="font-display text-3xl font-semibold">{shop.name}</h1>
          <p className="mt-1 flex flex-wrap gap-4 text-sm text-white/90">
            {shop.reviewCount > 0 ? (
              <span className="inline-flex items-center gap-1"><Star className="h-4 w-4 fill-current" /> {shop.rating.toFixed(1)} ({shop.reviewCount})</span>
            ) : <span>New shop</span>}
            <span className="inline-flex items-center gap-1"><Clock className="h-4 w-4" /> {shop.hours.open}–{shop.hours.close}</span>
            <span>{shop.isOpen ? "Open now" : "Closed"} · {shop.city}</span>
          </p>
        </div>
      </div>
      <div className="page-wrap py-6">
        {shop.description ? <p className="mb-4 max-w-3xl text-sm text-muted-foreground">{shop.description}</p> : null}
        <nav aria-label="Categories" className="flex gap-2 overflow-x-auto pb-4">
          <Link href={`/shops/${shop.id}`} aria-current={!categoryId ? "page" : undefined} className={cn("rounded-full border px-3 py-1.5 text-sm", !categoryId && "bg-primary text-primary-foreground")}>All</Link>
          {store.categories.map((category) => (
            <Link
              key={category.id}
              href={`/shops/${shop.id}?category=${category.id}`}
              aria-current={categoryId === category.id ? "page" : undefined}
              className={cn("whitespace-nowrap rounded-full border px-3 py-1.5 text-sm", categoryId === category.id && "bg-primary text-primary-foreground")}
            >
              {category.name}
            </Link>
          ))}
        </nav>
        <ProductGrid
          filters={{ shopId: shop.id, categoryId }}
          empty={{ title: categoryId ? "Nothing in this category yet" : "This shop hasn't added products yet", description: "Check back soon." }}
        />
        <ShopReviews shopId={shop.id} />
      </div>
    </div>
  );
}
