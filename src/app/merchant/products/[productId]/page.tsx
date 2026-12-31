"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ImagePlus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { useStoreSnapshot } from "@/hooks/use-async";
import { productService } from "@/services/product.service";
import { inventoryService } from "@/services/inventory.service";
import { fieldErrors } from "@/lib/api-client";
import { PageHeader } from "@/components/ops/ops-shell";
import { ErrorState } from "@/components/shared/error-state";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { discountPercent, formatInr } from "@/lib/format";
import type { CatalogProduct, ShopListing } from "@/types";
import { useFeatures } from "@/lib/features";

const SIZE_UNITS = ["g", "kg", "ml", "L", "pcs"] as const;
type SizeUnit = (typeof SIZE_UNITS)[number];
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/** "500 g" → { value: "500", unit: "g" }; "1 unit" (no size) → empty. */
function parseUnit(unit: string): { value: string; unit: SizeUnit } {
  const m = unit.match(/^([\d.]+)\s*(g|kg|ml|L|pcs)$/);
  return m ? { value: m[1], unit: m[2] as SizeUnit } : { value: "", unit: "g" };
}

export default function MerchantProductEditPage({ params }: { params: Promise<{ productId: string }> }) {
  const { productId } = use(params);
  const { user } = useAuth();
  const store = useStoreSnapshot();
  const shopId = user?.shopId ?? "";

  const product = store.catalog.find((p) => p.id === productId);
  const listing = store.listings.find((l) => l.productId === productId && l.shopId === shopId);

  if (!product || !listing) {
    return (
      <div className="py-12">
        <ErrorState message="This product isn't in your shop." />
        <div className="mt-4"><Button asChild variant="outline"><Link href="/merchant/products">Back to products</Link></Button></div>
      </div>
    );
  }

  const owned = product.ownerShopId === shopId;

  return (
    <div className="space-y-6">
      <Link href="/merchant/products" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to products
      </Link>

      <PageHeader
        title={product.name}
        description={owned ? "Your product. Edit its details, price, stock and availability." : "A product from the platform catalogue. You set the price, stock and availability in your shop."}
        crumbs={[{ label: "Merchant", href: "/merchant" }, { label: "Products", href: "/merchant/products" }, { label: product.name }]}
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          {owned ? <DetailsCard product={product} /> : null}
          <PriceStockCard product={product} listing={listing} owned={owned} />
          <DeleteCard product={product} shopId={shopId} reserved={listing.reserved} />
        </div>
        <PhotoCard product={product} owned={owned} />
      </div>
    </div>
  );
}

function DetailsCard({ product }: { product: CatalogProduct }) {
  const store = useStoreSnapshot();
  const initialSize = parseUnit(product.unit);
  const [f, setF] = useState({ name: product.name, brand: product.brand, categoryId: product.categoryId, size: initialSize.value, sizeUnit: initialSize.unit });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((v) => ({ ...v, [k]: e.target.value }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (f.name.trim().length < 2) local.name = "Enter the product name";
    if (!f.brand.trim()) local.brand = "Enter the brand";
    if (f.size && !(Number(f.size) > 0)) local["size.value"] = "Enter a number greater than 0, or leave it empty";
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      await productService.updateShopProduct(product.id, {
        name: f.name.trim(), brand: f.brand.trim(), categoryId: f.categoryId,
        size: f.size ? { value: Number(f.size), unit: f.sizeUnit } : null,
      });
      toast.success("Product details saved");
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-6">
      <h2 className="font-display text-base font-semibold">Product details</h2>
      <p className="text-xs text-muted-foreground">Past orders keep the details they were placed with.</p>
      <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={(e) => void save(e)} noValidate>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="name">Product name</Label>
          <Input id="name" value={f.name} onChange={set("name")} className={errors.name ? "border-destructive" : undefined} />
          {errors.name ? <p className="text-xs text-destructive">{errors.name}</p> : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="brand">Brand</Label>
          <Input id="brand" value={f.brand} onChange={set("brand")} className={errors.brand ? "border-destructive" : undefined} />
          {errors.brand ? <p className="text-xs text-destructive">{errors.brand}</p> : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="category">Category</Label>
          <select id="category" value={f.categoryId} onChange={set("categoryId")} className="flex h-10 w-full rounded-md border bg-background px-3 text-sm">
            {store.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="size">Size / weight <span className="font-normal text-muted-foreground">(optional)</span></Label>
          <div className="flex max-w-xs gap-2">
            <Input id="size" type="number" min="0" step="any" placeholder="e.g. 500" value={f.size} onChange={set("size")} className={errors["size.value"] ? "border-destructive" : undefined} />
            <select aria-label="Size unit" value={f.sizeUnit} onChange={set("sizeUnit")} className="h-10 rounded-md border bg-background px-2 text-sm">
              {SIZE_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>
          {errors["size.value"] ? <p className="text-xs text-destructive">{errors["size.value"]}</p> : null}
        </div>
        <div className="sm:col-span-2"><Button disabled={busy} className="gap-2"><Save className="h-4 w-4" /> {busy ? "Saving..." : "Save details"}</Button></div>
      </form>
    </Card>
  );
}

function PriceStockCard({ product, listing, owned }: { product: CatalogProduct; listing: ShopListing; owned: boolean }) {
  const router = useRouter();
  const [price, setPrice] = useState(listing.price);
  const [stock, setStock] = useState(listing.stock);
  const [status, setStatus] = useState<"active" | "disabled">(listing.status === "disabled" ? "disabled" : "active");
  const [saving, setSaving] = useState(false);
  const off = discountPercent(product.mrp, price);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!(price > 0)) return void toast.error("Enter a valid price");
    if (!Number.isInteger(stock) || stock < 0) return void toast.error("Stock must be 0 or more");
    setSaving(true);
    try {
      await productService.updateListing(listing.id, { price, status });
      if (stock !== listing.stock) await inventoryService.updateInventory(listing.id, stock, "correction");
      toast.success("Saved");
      router.push("/merchant/products");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="p-6">
      <h2 className="font-display text-base font-semibold">Price, stock and availability</h2>
      <form onSubmit={(e) => void save(e)} className="mt-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="price">Price (₹)</Label>
            <Input id="price" type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(Number(e.target.value))} />
            {!owned ? <p className="text-[11px] text-muted-foreground">MRP {formatInr(product.mrp)}{off > 0 ? ` · ${off}% off` : ""}. You can&apos;t sell above MRP.</p> : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="stock">Quantity in stock</Label>
            <Input id="stock" type="number" min="0" step="1" value={stock} onChange={(e) => setStock(Number(e.target.value))} />
            <p className="text-[11px] text-muted-foreground">In unfinished orders: {listing.reserved}</p>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label>Availability</Label>
          <Select value={status} onValueChange={(v) => setStatus(v as "active" | "disabled")}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="active">On sale (shown as out of stock automatically when stock runs out)</SelectItem>
              <SelectItem value="disabled">Hidden from customers</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="outline" asChild><Link href="/merchant/products">Cancel</Link></Button>
          <Button type="submit" disabled={saving} className="gap-2"><Save className="h-4 w-4" /> {saving ? "Saving..." : "Save"}</Button>
        </div>
      </form>
    </Card>
  );
}

function PhotoCard({ product, owned }: { product: CatalogProduct; owned: boolean }) {
  const [busy, setBusy] = useState(false);
  const { uploads } = useFeatures();
  return (
    <Card className="h-fit p-6">
      <h3 className="font-display text-base font-semibold">Photo</h3>
      <div className="mt-4">
        {product.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.image} alt={product.name} className="h-56 w-full rounded-xl border object-cover" />
        ) : (
          <div className="flex h-56 w-full items-center justify-center rounded-xl border border-dashed text-sm text-muted-foreground">No photo yet</div>
        )}
      </div>
      {owned && !uploads ? (
        <p className="mt-3 text-xs text-muted-foreground">Photo upload isn&apos;t available in this preview.</p>
      ) : owned ? (
        <label className={`mt-3 inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm ${busy ? "opacity-50" : "cursor-pointer hover:bg-muted"}`}>
          <ImagePlus className="h-4 w-4" /> {busy ? "Uploading..." : product.image ? "Change photo" : "Add photo"}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            disabled={busy}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              if (file.size > MAX_PHOTO_BYTES) return void toast.error("Photo is larger than 5 MB");
              setBusy(true);
              try {
                await productService.uploadProductPhoto(product.id, file);
                toast.success("Photo updated");
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Upload failed");
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
      ) : (
        <p className="mt-3 text-xs text-muted-foreground">Catalogue products use the platform&apos;s photo and details.</p>
      )}
      <div className="mt-4 space-y-1.5 text-xs">
        <div className="flex justify-between border-b pb-1.5"><span className="text-muted-foreground">Brand</span><span className="font-medium">{product.brand || "—"}</span></div>
        <div className="flex justify-between border-b pb-1.5"><span className="text-muted-foreground">Size</span><span className="font-medium">{product.unit}</span></div>
      </div>
    </Card>
  );
}

function DeleteCard({ product, shopId, reserved }: { product: CatalogProduct; shopId: string; reserved: number }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      const r = await productService.deleteShopProduct(product.id, shopId);
      toast.success(r.archived ? `${product.name} was removed. It was ordered before, so it's archived to keep your order history.` : `${product.name} was deleted`);
      router.push("/merchant/products");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete");
      setBusy(false);
    }
  }

  return (
    <Card className="border-destructive/30 p-6">
      <h2 className="flex items-center gap-2 font-display text-base font-semibold text-destructive"><Trash2 className="h-4 w-4" /> Delete product</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Removes it from your shop. If it was ever ordered it is archived instead, so past orders and earnings stay correct.
        {reserved > 0 ? " It's in unfinished orders right now, so it can't be removed until those are completed or rejected." : ""}
      </p>
      {confirming ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-sm">Delete {product.name}?</span>
          <Button variant="destructive" size="sm" disabled={busy} onClick={() => void remove()}>{busy ? "Deleting..." : "Yes, delete"}</Button>
          <Button variant="outline" size="sm" onClick={() => setConfirming(false)}>Cancel</Button>
        </div>
      ) : (
        <Button variant="outline" size="sm" className="mt-3 text-destructive" disabled={reserved > 0} onClick={() => setConfirming(true)}>Delete product</Button>
      )}
    </Card>
  );
}
