import Link from "next/link";
import { Clock, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ImageWithFallback } from "@/components/shared/image-fallback";
import type { Shop } from "@/types";

/** Rating only once the shop has real reviews; distance/delivery time are not shown (no real location data yet). */
export function ShopCard({ shop }: { shop: Shop }) {
  return (
    <article className="overflow-hidden rounded-2xl border bg-card shadow-card">
      <ImageWithFallback src={shop.banner || shop.image} alt="" kind="shop" className="h-36 w-full object-cover" />
      <div className="space-y-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-display text-lg font-semibold">{shop.name}</h3>
          {shop.reviewCount > 0 ? (
            <Badge variant="success" className="gap-1" aria-label={`Rated ${shop.rating.toFixed(1)} from ${shop.reviewCount} reviews`}>
              <Star className="h-3 w-3 fill-current" /> {shop.rating.toFixed(1)}
            </Badge>
          ) : (
            <Badge variant="secondary">New</Badge>
          )}
        </div>
        {shop.description ? <p className="line-clamp-2 text-sm text-muted-foreground">{shop.description}</p> : null}
        <p className="flex flex-wrap gap-3 text-xs text-muted-foreground">
          <span>{shop.city}</span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" /> {shop.hours.open}–{shop.hours.close}
          </span>
          <span className={shop.isOpen ? "text-emerald-700" : ""}>{shop.isOpen ? "Open now" : "Closed"}</span>
        </p>
        <Link href={`/shops/${shop.id}`} className="inline-flex text-sm font-medium text-primary">
          View shop
        </Link>
      </div>
    </article>
  );
}
