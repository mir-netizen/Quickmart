"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { discountPercent, formatInr } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/shared/error-state";
import { ConfirmationDialog } from "@/components/shared/confirmation-dialog";
import { ImageWithFallback } from "@/components/shared/image-fallback";
import { isCartConflict, useCart } from "@/hooks/use-cart";
import { useAsync } from "@/hooks/use-async";
import { productService } from "@/services/product.service";

export default function CustomerProductDetailPage() {
  const { productId } = useParams<{ productId: string }>();
  const shopId = useSearchParams().get("shop") ?? undefined;
  const cart = useCart();
  // Only this product is loaded, never the whole catalogue.
  const { data, loading, error } = useAsync(() => productService.getProductAvailability(productId, shopId), [productId, shopId]);
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState<{ current?: string; next?: string } | null>(null);

  if (loading && !data) {
    return (
      <div className="page-wrap grid gap-8 py-8 md:grid-cols-2" aria-busy="true">
        <Skeleton className="aspect-square w-full rounded-3xl" />
        <div className="space-y-3"><Skeleton className="h-8 w-2/3" /><Skeleton className="h-6 w-1/3" /><Skeleton className="h-24 w-full" /></div>
      </div>
    );
  }
  if (error || !data) {
    return <div className="page-wrap py-10"><ErrorState message="This product isn't available right now." /></div>;
  }

  const { product, listing, shop } = data;
  const off = discountPercent(product.mrp, listing.price);
  const available = Math.max(0, listing.stock - listing.reserved);

  async function add() {
    setBusy(true);
    try {
      await cart.add(listing.id, qty);
    } catch (err) {
      if (isCartConflict(err)) setConflict({ current: err.currentShop, next: err.nextShop });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-wrap grid gap-8 py-8 md:grid-cols-2">
      <ImageWithFallback src={product.image} alt={product.name} className="aspect-square w-full rounded-3xl object-cover shadow-card" />
      <div>
        <p className="text-sm text-muted-foreground">{product.brand}</p>
        <h1 className="mt-1 font-display text-4xl font-semibold">{product.name}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{product.unit} · from <Link className="text-primary" href={`/shops/${shop.id}`}>{shop.name}</Link></p>
        <div className="mt-4">
          <p className="text-3xl font-semibold">{formatInr(listing.price)}</p>
          {off > 0 ? (
            <p className="text-sm text-muted-foreground">
              MRP <span className="line-through">{formatInr(product.mrp)}</span> · <span className="text-emerald-700">{off}% OFF</span>
            </p>
          ) : null}
        </div>
        {product.description ? <p className="mt-4 text-sm leading-6 text-muted-foreground">{product.description}</p> : null}
        <p className="mt-4 text-sm">{available > 0 ? "✓ In stock" : "Currently out of stock"}</p>
        <div className="mt-6 flex items-center gap-3">
          <div className="flex items-center rounded-full border" role="group" aria-label="Quantity">
            <button className="px-3 py-2" type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Decrease quantity">-</button>
            <span className="w-8 text-center" aria-live="polite">{qty}</span>
            <button className="px-3 py-2" type="button" onClick={() => setQty((q) => Math.min(Math.max(available, 1), q + 1))} aria-label="Increase quantity">+</button>
          </div>
          <Button size="lg" disabled={busy || available === 0} onClick={() => void add()}>{busy ? "Adding..." : available === 0 ? "Out of stock" : "Add to cart"}</Button>
        </div>
      </div>
      <ConfirmationDialog
        open={Boolean(conflict)}
        onOpenChange={() => setConflict(null)}
        title="Start a new cart?"
        description={`Your cart contains items from ${conflict?.current}. Start a new cart with ${conflict?.next}?`}
        confirmLabel="Clear cart & continue"
        onConfirm={async () => {
          await cart.replaceAndAdd(listing.id, qty);
          setConflict(null);
        }}
      />
    </div>
  );
}
