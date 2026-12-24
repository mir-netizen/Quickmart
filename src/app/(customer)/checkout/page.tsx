"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAuth } from "@/hooks/use-auth";
import { useCart } from "@/hooks/use-cart";
import { useStoreSnapshot } from "@/hooks/use-async";
import { orderService } from "@/services/order.service";
import { userService } from "@/services/user.service";
import { PriceBreakdown } from "@/components/shared/price-breakdown";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { formatInr } from "@/lib/format";
import type { PaymentMethod } from "@/types";

const schema = z.object({
  addressId: z.string().min(1, "Choose an address"),
  paymentMethod: z.enum(["upi", "cod"]),
  notes: z.string().max(500, "Keep notes under 500 characters").optional(),
});

const PAYMENT_OPTIONS: { value: PaymentMethod; label: string; hint: string }[] = [
  { value: "upi", label: "UPI", hint: "Pay the shop directly with any UPI app. The shop confirms once the money arrives." },
  { value: "cod", label: "Cash on delivery", hint: "Pay the shop in cash when you receive your order." },
];

function newAttemptKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export default function CustomerCheckoutPage() {
  const { user } = useAuth();
  const cart = useCart();
  const store = useStoreSnapshot();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [couponInput, setCouponInput] = useState("");
  const [couponMessage, setCouponMessage] = useState<string | null>(null);
  // One key per checkout attempt: retries of the same attempt can never create a second order.
  const attemptKey = useRef(newAttemptKey());

  const addresses = store.addresses.filter((item) => item.userId === user?.id);
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      addressId: store.selectedAddressId ?? addresses.find((a) => a.isDefault)?.id ?? addresses[0]?.id ?? "",
      paymentMethod: (cart.shop?.acceptsUpi === false ? "cod" : "upi") as "upi" | "cod",
      notes: "",
    },
  });

  if (!user) {
    return <div className="page-wrap py-10"><EmptyState title="Sign in to checkout" description="You need an account to place an order." action={{ label: "Sign in", href: "/login" }} /></div>;
  }
  if (!cart.lines.length) {
    return <div className="page-wrap py-10"><EmptyState title="Nothing to checkout" description="Add items before placing an order." action={{ label: "Go to cart", href: "/cart" }} /></div>;
  }

  async function applyCoupon() {
    setCouponMessage(null);
    if (!couponInput.trim()) return;
    try {
      await cart.applyCoupon(couponInput.trim());
      setCouponInput("");
    } catch (err) {
      setCouponMessage(err instanceof Error ? err.message : "This coupon cannot be applied");
    }
  }

  return (
    <div className="page-wrap grid gap-8 py-8 lg:grid-cols-[1fr_360px]">
      <form
        className="space-y-6"
        onSubmit={form.handleSubmit(async (values) => {
          setBusy(true);
          setError(null);
          try {
            userService.setSelectedAddressId(values.addressId);
            const order = await orderService.createOrder({
              addressId: values.addressId,
              paymentMethod: values.paymentMethod,
              notes: values.notes,
              idempotencyKey: attemptKey.current,
            });
            router.push(`/orders/${order.id}`);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not place order");
          } finally {
            setBusy(false);
          }
        })}
      >
        <h1 className="font-display text-3xl font-semibold">Checkout</h1>

        <section className="rounded-2xl border bg-card p-5 shadow-card">
          <h2 className="font-medium">Delivery address</h2>
          {addresses.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              You have no saved address. <Link className="text-primary" href="/profile/addresses">Add one</Link> to continue.
            </p>
          ) : (
            <RadioGroup
              className="mt-3 space-y-2"
              value={form.watch("addressId")}
              onValueChange={(value) => form.setValue("addressId", value, { shouldValidate: true })}
            >
              {addresses.map((address) => (
                <label key={address.id} className="flex cursor-pointer items-start gap-3 rounded-xl border p-3">
                  <RadioGroupItem value={address.id} />
                  <span>
                    <span className="font-medium">{address.label}</span>
                    <span className="block text-sm text-muted-foreground">{address.line1}, {address.city} {address.pincode}</span>
                  </span>
                </label>
              ))}
            </RadioGroup>
          )}
          {form.formState.errors.addressId ? <p className="mt-2 text-xs text-destructive">{form.formState.errors.addressId.message}</p> : null}
        </section>

        <section className="rounded-2xl border bg-card p-5 shadow-card">
          <h2 className="font-medium">Order summary</h2>
          <ul className="mt-3 space-y-1 text-sm">
            {cart.lines.map((line) => (
              <li key={line.listingId} className="flex justify-between">
                <span>{line.product.name} × {line.quantity}</span>
                <span>{formatInr(line.lineTotal)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border bg-card p-5 shadow-card">
          <Label htmlFor="coupon">Coupon</Label>
          {cart.coupon ? (
            <div className="mt-2 flex items-center justify-between rounded-xl border border-dashed p-3 text-sm">
              <span><span className="font-medium">{cart.coupon.code}</span> · {cart.coupon.label}</span>
              <Button type="button" variant="ghost" size="sm" onClick={() => void cart.removeCoupon()}>Remove</Button>
            </div>
          ) : (
            <div className="mt-2 flex gap-2">
              <Input id="coupon" placeholder="Enter coupon code" value={couponInput} onChange={(e) => setCouponInput(e.target.value)} />
              <Button type="button" variant="outline" onClick={() => void applyCoupon()} disabled={!couponInput.trim()}>Apply</Button>
            </div>
          )}
          {couponMessage || cart.couponError ? (
            <p className="mt-2 text-xs text-destructive">{couponMessage ?? cart.couponError}</p>
          ) : null}
          {cart.couponError && cart.cart.couponCode ? (
            <Button type="button" variant="link" size="sm" className="px-0" onClick={() => void cart.removeCoupon()}>Remove coupon</Button>
          ) : null}
        </section>

        <section className="rounded-2xl border bg-card p-5 shadow-card">
          <h2 className="font-medium">Payment method</h2>
          <RadioGroup
            className="mt-3 space-y-2"
            value={form.watch("paymentMethod")}
            onValueChange={(v) => form.setValue("paymentMethod", v as "upi" | "cod")}
          >
            {PAYMENT_OPTIONS.map((option) => {
              // A shop that hasn't published a UPI ID / QR can only be paid in cash.
              const unavailable = option.value === "upi" && cart.shop?.acceptsUpi === false;
              return (
                <label key={option.value} className={`flex items-start gap-3 rounded-xl border p-3 ${unavailable ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}>
                  <RadioGroupItem value={option.value} disabled={unavailable} />
                  <span>
                    <span className="font-medium">{option.label}</span>
                    <span className="block text-xs text-muted-foreground">{unavailable ? "This shop has not set up UPI yet." : option.hint}</span>
                  </span>
                </label>
              );
            })}
          </RadioGroup>
        </section>

        <section className="rounded-2xl border bg-card p-5 shadow-card">
          <Label htmlFor="notes">Notes for the shop (optional)</Label>
          <Textarea id="notes" rows={2} className="mt-2" placeholder="e.g. ring the bell twice" {...form.register("notes")} />
          {form.formState.errors.notes ? <p className="mt-2 text-xs text-destructive">{form.formState.errors.notes.message}</p> : null}
        </section>

        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <Button className="w-full" size="lg" disabled={busy || addresses.length === 0 || Boolean(cart.couponError)}>
          {busy ? "Placing order..." : `Place order · ${formatInr(cart.total)}`}
        </Button>
      </form>
      <aside className="h-fit rounded-2xl border bg-card p-5 shadow-card">
        <PriceBreakdown subtotal={cart.subtotal} deliveryFee={cart.deliveryFee} discount={cart.discount} total={cart.total} />
      </aside>
    </div>
  );
}
