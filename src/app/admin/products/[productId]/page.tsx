"use client";

import { use, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { useAsync, useStoreSnapshot } from "@/hooks/use-async";
import { productService } from "@/services/product.service";
import { PageHeader } from "@/components/ops/ops-shell";
import { ErrorState } from "@/components/shared/error-state";
import { ImageWithFallback } from "@/components/shared/image-fallback";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatInr } from "@/lib/format";

/** Product moderation: admins see a shop's product and can hide it from customers (or show it again). */
export default function AdminProductPage({ params }: { params: Promise<{ productId: string }> }) {
  const { productId } = use(params);
  const store = useStoreSnapshot();
  const { data: product, loading, error, setData } = useAsync(() => productService.getProductById(productId), [productId]);
  const [busy, setBusy] = useState(false);

  if (loading && !product) return <p className="p-8 text-sm text-muted-foreground">Loading…</p>;
  if (error || !product) {
    return (
      <div className="py-12">
        <ErrorState message="Product not found." />
        <div className="mt-4"><Button asChild variant="outline"><Link href="/admin/products">Back to products</Link></Button></div>
      </div>
    );
  }

  const shop = store.shops.find((s) => s.id === product.ownerShopId);
  const category = store.categories.find((c) => c.id === product.categoryId);

  async function toggle() {
    setBusy(true);
    try {
      setData(await productService.updateCatalogProduct(product!.id, { active: !product!.active }));
      toast.success(product!.active ? "Hidden from customers" : "Visible to customers again");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update the product");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Link href="/admin/products" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to products
      </Link>
      <PageHeader
        title={product.name}
        description={shop ? `Sold by ${shop.name}` : product.ownerShopId ? "Sold by a shop" : "Platform catalogue product (retired)"}
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Products", href: "/admin/products" }, { label: product.name }]}
      />
      <div className="grid gap-6 md:grid-cols-[320px_1fr]">
        <ImageWithFallback src={product.image} alt={product.name} className="aspect-square w-full rounded-2xl border object-cover" />
        <Card className="space-y-3 p-6 text-sm">
          <Row label="Brand" value={product.brand || "—"} />
          <Row label="Category" value={category?.name ?? "—"} />
          <Row label="Size" value={product.unit} />
          <Row label="Price" value={formatInr(product.mrp)} />
          <Row label="Shop" value={shop ? shop.name : "—"} />
          <Row label="Visible to customers" value={product.active ? "Yes" : "No (hidden)"} />
          {product.description ? <p className="pt-2 text-muted-foreground">{product.description}</p> : null}
          <div className="flex flex-wrap gap-2 pt-3">
            <Button variant={product.active ? "outline" : "default"} className={product.active ? "text-destructive" : ""} disabled={busy} onClick={() => void toggle()}>
              {busy ? "Saving..." : product.active ? "Hide from customers" : "Show to customers"}
            </Button>
            {shop ? <Button variant="ghost" asChild><Link href={`/admin/shops/${shop.id}`}>Open shop</Link></Button> : null}
          </div>
          <p className="text-xs text-muted-foreground">Product details are managed by the shop. Hiding is for policy problems (e.g. a prohibited item).</p>
        </Card>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between border-b pb-2 last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}
