"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ImagePlus, PackagePlus, X } from "lucide-react";
import { toast } from "sonner";
import { useStoreSnapshot } from "@/hooks/use-async";
import { productService } from "@/services/product.service";
import { fieldErrors } from "@/lib/api-client";
import { PageHeader } from "@/components/ops/ops-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFeatures } from "@/lib/features";

const SIZE_UNITS = [
  { value: "g", label: "grams (g)" },
  { value: "kg", label: "kilograms (kg)" },
  { value: "ml", label: "millilitres (ml)" },
  { value: "L", label: "litres (L)" },
  { value: "pcs", label: "pieces" },
] as const;
type SizeUnit = (typeof SIZE_UNITS)[number]["value"];
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/** A merchant adds their OWN product: it is created for this shop only, with its price and opening stock. */
export default function MerchantAddProductPage() {
  const router = useRouter();
  const store = useStoreSnapshot();
  const categories = store.categories;

  const [f, setF] = useState({ name: "", brand: "", categoryId: "", size: "", sizeUnit: "g" as SizeUnit, quantity: "", price: "" });
  const [photo, setPhoto] = useState<File | null>(null);
  const { uploads } = useFeatures();
  const [preview, setPreview] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!photo) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((v) => ({ ...v, [k]: e.target.value }));

  function validate(): Record<string, string> {
    const e: Record<string, string> = {};
    if (f.name.trim().length < 2) e.name = "Enter the product name";
    if (!f.brand.trim()) e.brand = "Enter the brand";
    if (!f.categoryId) e.categoryId = "Choose a category";
    if (f.size && !(Number(f.size) > 0)) e["size.value"] = "Enter a number greater than 0, or leave it empty";
    if (f.quantity === "" || !Number.isInteger(Number(f.quantity)) || Number(f.quantity) < 0) e.quantity = "Enter how many you have in stock (0 or more)";
    if (!(Number(f.price) > 0)) e.price = "Enter the selling price";
    return e;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const local = validate();
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      const { product, photoError } = await productService.createShopProduct(
        {
          name: f.name.trim(),
          brand: f.brand.trim(),
          categoryId: f.categoryId,
          size: f.size ? { value: Number(f.size), unit: f.sizeUnit } : undefined,
          quantity: Number(f.quantity),
          price: Number(f.price),
        },
        photo,
      );
      if (photoError) toast.warning(`${product.name} was added, but the photo failed: ${photoError}`);
      else toast.success(`${product.name} added to your shop`);
      router.push("/merchant/products");
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(err instanceof Error ? err.message : "Could not add the product");
    } finally {
      setBusy(false);
    }
  }

  const err = (k: string) => (errors[k] ? <p className="text-xs text-destructive">{errors[k]}</p> : null);

  return (
    <div className="space-y-6">
      <Link href="/merchant/products" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to products
      </Link>

      <PageHeader
        title="Add a product"
        description="Add something you sell. It appears in your shop for customers once your shop is approved."
        crumbs={[{ label: "Merchant", href: "/merchant" }, { label: "Products", href: "/merchant/products" }, { label: "Add" }]}
      />

      <Card className="max-w-3xl p-6">
        <form className="grid gap-5 sm:grid-cols-2" onSubmit={(e) => void submit(e)} noValidate>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="name">Product name</Label>
            <Input id="name" placeholder="e.g. Toned Milk" value={f.name} onChange={set("name")} className={errors.name ? "border-destructive" : undefined} />
            {err("name")}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="brand">Brand</Label>
            <Input id="brand" placeholder="e.g. Amul" value={f.brand} onChange={set("brand")} className={errors.brand ? "border-destructive" : undefined} />
            {err("brand")}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="category">Category</Label>
            <select
              id="category"
              value={f.categoryId}
              onChange={set("categoryId")}
              className={`flex h-10 w-full rounded-md border bg-background px-3 text-sm ${errors.categoryId ? "border-destructive" : ""}`}
            >
              <option value="">Choose a category</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <p className="text-[11px] text-muted-foreground">Customers browse by category.</p>
            {err("categoryId")}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="size">Size / weight <span className="font-normal text-muted-foreground">(optional)</span></Label>
            <div className="flex gap-2">
              <Input id="size" type="number" min="0" step="any" inputMode="decimal" placeholder="e.g. 500" value={f.size} onChange={set("size")} className={errors["size.value"] ? "border-destructive" : undefined} />
              <select aria-label="Size unit" value={f.sizeUnit} onChange={set("sizeUnit")} className="h-10 rounded-md border bg-background px-2 text-sm">
                {SIZE_UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
              </select>
            </div>
            {err("size.value")}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="quantity">Quantity in stock</Label>
            <Input id="quantity" type="number" min="0" step="1" inputMode="numeric" placeholder="e.g. 20" value={f.quantity} onChange={set("quantity")} className={errors.quantity ? "border-destructive" : undefined} />
            {err("quantity")}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="price">Price (₹)</Label>
            <Input id="price" type="number" min="0" step="0.01" inputMode="decimal" placeholder="e.g. 54" value={f.price} onChange={set("price")} className={errors.price ? "border-destructive" : undefined} />
            {err("price")}
          </div>

          {uploads ? (
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Photo <span className="font-normal text-muted-foreground">(optional)</span></Label>
            <div className="flex flex-wrap items-center gap-4">
              {preview ? (
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={preview} alt="Product preview" className="h-24 w-24 rounded-xl border object-cover" />
                  <button type="button" aria-label="Remove photo" onClick={() => setPhoto(null)} className="absolute -right-2 -top-2 rounded-full border bg-background p-1 shadow">
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <div className="flex h-24 w-24 items-center justify-center rounded-xl border border-dashed text-muted-foreground"><ImagePlus className="h-6 w-6" /></div>
              )}
              <label className="inline-flex h-9 cursor-pointer items-center rounded-md border px-3 text-sm hover:bg-muted">
                {photo ? "Change photo" : "Choose photo"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    if (file.size > MAX_PHOTO_BYTES) {
                      toast.error("Photo is larger than 5 MB");
                      return;
                    }
                    setPhoto(file);
                  }}
                />
              </label>
              <p className="text-xs text-muted-foreground">JPG, PNG or WEBP, up to 5 MB.</p>
            </div>
          </div>
          ) : (
            <p className="text-xs text-muted-foreground sm:col-span-2">Photo upload isn&apos;t available in this preview; your product shows a placeholder image.</p>
          )}

          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" disabled={busy} className="gap-2"><PackagePlus className="h-4 w-4" /> {busy ? "Adding..." : "Add product"}</Button>
            <Button type="button" variant="outline" asChild><Link href="/merchant/products">Cancel</Link></Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
