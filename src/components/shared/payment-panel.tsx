"use client";

import { useState } from "react";
import Link from "next/link";
import { Copy, ExternalLink, ReceiptText, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { useAsync } from "@/hooks/use-async";
import { useRealtime } from "@/providers/realtime-bridge";
import { paymentService } from "@/services/payment.service";
import { syncOrders } from "@/services/sync";
import { SecureImage } from "@/components/shared/secure-file";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateTime, formatInr } from "@/lib/format";
import type { OrderPayment } from "@/types";

const EVENT_LABELS: Record<string, string> = {
  SUBMITTED: "Customer reported payment",
  CONFIRMED: "Payment confirmed",
  REJECTED: "Payment not received",
  EXPIRED: "Not paid in time; order cancelled",
  COD_COLLECTED: "Cash collected on delivery",
  REFUND_REQUESTED: "Refund requested",
  REFUND_APPROVED: "Refund approved",
  REFUND_REJECTED: "Refund declined",
  REFUND_PROCESSED: "Refund sent to customer",
};

function PaymentHistory({ payment }: { payment: OrderPayment }) {
  if (!payment.events.length) return null;
  return (
    <div className="mt-4 border-t pt-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Payment history</p>
      <ol className="mt-2 space-y-2">
        {payment.events.map((e, i) => (
          <li key={i} className="text-xs">
            <span className="font-medium">{EVENT_LABELS[e.type] ?? e.type}</span>
            <span className="text-muted-foreground"> · {formatDateTime(e.at)}{e.actorRole === "SYSTEM" ? " · automatic" : ` · by ${e.actorRole.toLowerCase()}`}</span>
            {e.reference ? <span className="block font-mono text-[11px] text-muted-foreground">Ref {e.reference}</span> : null}
            {e.note ? <span className="block text-muted-foreground">{e.note}</span> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

function RefundList({ payment }: { payment: OrderPayment }) {
  if (!payment.refunds.length) return null;
  return (
    <div className="mt-4 space-y-2 border-t pt-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Refunds</p>
      {payment.refunds.map((r) => (
        <div key={r.id} className="rounded-lg border p-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold">{formatInr(r.amount)}</span>
            <StatusBadge status={r.status} />
          </div>
          <p className="mt-1 text-muted-foreground">{r.reason}</p>
          {r.refundRef ? <p className="mt-1 font-mono">Refund ref {r.refundRef}</p> : null}
          {r.decisionNote ? <p className="mt-1 text-muted-foreground">Note: {r.decisionNote}</p> : null}
        </div>
      ))}
    </div>
  );
}

/** Customer: how to pay, report the UPI reference, follow the confirmation, see refunds, open the receipt. */
export function CustomerPaymentPanel({ orderId }: { orderId: string }) {
  const { data: payment, loading, error, setData, reload } = useAsync(() => paymentService.getOrderPayment(orderId), [orderId]);
  useRealtime(["PAYMENT_STATUS_UPDATED", "ORDER_STATUS_UPDATED", "RECONNECTED"], (p) => { if (!p.orderId || p.orderId === orderId) void reload(); });
  const [utr, setUtr] = useState("");
  const [busy, setBusy] = useState(false);

  if (loading && !payment) return <Card className="p-5 text-sm text-muted-foreground">Loading payment…</Card>;
  if (error || !payment) return <Card className="p-5 text-sm text-destructive">{error ?? "Payment unavailable"}</Card>;

  async function submit() {
    if (!/^\d{12}$/.test(utr.trim())) {
      toast.error("Enter the 12-digit UPI reference number from your payment app");
      return;
    }
    setBusy(true);
    try {
      setData(await paymentService.submitPayment(orderId, utr.trim()));
      setUtr("");
      toast.success("Thanks! The shop will confirm once the money arrives.");
      void syncOrders();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not submit the payment");
    } finally {
      setBusy(false);
    }
  }

  const ins = payment.instructions;
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-base font-semibold">Payment</h3>
        <StatusBadge status={payment.status} />
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {payment.method === "upi" ? "UPI, paid directly to the shop" : payment.method === "cod" ? "Cash on delivery" : payment.method.toUpperCase()} · {formatInr(payment.amount)}
      </p>

      {payment.method === "upi" && payment.status === "pending" && payment.canSubmit && ins ? (
        <div className="mt-4 space-y-3">
          <div className="rounded-xl border bg-muted/40 p-3 text-sm">
            <p className="font-medium">1. Pay {formatInr(payment.amount)} to {ins.payeeName}</p>
            {ins.upiId ? (
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="font-mono text-xs">{ins.upiId}</span>
                <Button size="sm" variant="ghost" className="h-7 gap-1" onClick={() => { void navigator.clipboard?.writeText(ins.upiId); toast.success("UPI ID copied"); }}>
                  <Copy className="h-3.5 w-3.5" /> Copy
                </Button>
              </div>
            ) : null}
            {ins.qrPath ? <SecureImage path={ins.qrPath} alt="Shop UPI QR code" className="mx-auto mt-3 h-44 w-44 rounded-lg border bg-white object-contain p-2" /> : null}
            {ins.upiLink ? (
              <Button asChild size="sm" variant="outline" className="mt-3 w-full gap-1.5 md:hidden">
                <a href={ins.upiLink}><Smartphone className="h-4 w-4" /> Open UPI app</a>
              </Button>
            ) : null}
            {payment.payBy ? <p className="mt-2 text-xs text-muted-foreground">Pay by {formatDateTime(payment.payBy)}, or the order is cancelled automatically.</p> : null}
          </div>
          {payment.rejectionReason ? (
            <p className="rounded-lg bg-destructive/10 p-2 text-xs text-destructive">The shop could not find your last payment: {payment.rejectionReason}</p>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="utr">2. Enter the UPI reference number</Label>
            <Input id="utr" inputMode="numeric" maxLength={12} placeholder="12-digit UPI Ref No." value={utr} onChange={(e) => setUtr(e.target.value.replace(/\D/g, ""))} />
            <p className="text-[11px] text-muted-foreground">Find it in your UPI app under the payment details (UPI Ref No. / UTR).</p>
          </div>
          <Button className="w-full" disabled={busy} onClick={() => void submit()}>{busy ? "Submitting..." : "I have paid"}</Button>
        </div>
      ) : null}

      {payment.method === "upi" && payment.status === "pending" && !ins && payment.canSubmit ? (
        <p className="mt-3 text-sm text-muted-foreground">The shop has not published its UPI details. Please contact the shop.</p>
      ) : null}

      {payment.status === "submitted" ? (
        <p className="mt-3 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
          Waiting for the shop to confirm your payment (ref <span className="font-mono">{payment.reference}</span>).
        </p>
      ) : null}

      {payment.status === "paid" || payment.status === "refunded" ? (
        <Button asChild variant="outline" size="sm" className="mt-3 w-full gap-1.5">
          <Link href={`/orders/${orderId}/receipt`}><ReceiptText className="h-4 w-4" /> View receipt</Link>
        </Button>
      ) : null}

      <RefundList payment={payment} />
      <PaymentHistory payment={payment} />
    </Card>
  );
}

/** Shop (merchant) or admin: confirm or reject a reported UPI payment, record refunds sent. */
export function ShopPaymentPanel({ orderId, role }: { orderId: string; role: "merchant" | "admin" }) {
  const { data: payment, loading, error, setData, reload } = useAsync(() => paymentService.getOrderPayment(orderId), [orderId]);
  useRealtime(["PAYMENT_STATUS_UPDATED", "ORDER_STATUS_UPDATED", "RECONNECTED"], (p) => { if (!p.orderId || p.orderId === orderId) void reload(); });
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [refundRefs, setRefundRefs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  if (loading && !payment) return <Card className="p-5 text-sm text-muted-foreground">Loading payment…</Card>;
  if (error || !payment) return <Card className="p-5 text-sm text-destructive">{error ?? "Payment unavailable"}</Card>;

  async function act(fn: () => Promise<OrderPayment>, done: string) {
    setBusy(true);
    try {
      setData(await fn());
      setReason("");
      setNote("");
      toast.success(done);
      void syncOrders();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  async function sendRefund(id: string) {
    const ref = (refundRefs[id] ?? "").trim();
    if (!/^[A-Za-z0-9-]{6,50}$/.test(ref)) {
      toast.error("Enter the reference of the money you sent back (6-50 letters/digits)");
      return;
    }
    setBusy(true);
    try {
      await paymentService.markRefundProcessed(id, ref);
      toast.success("Refund recorded");
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not record the refund");
    } finally {
      setBusy(false);
    }
  }

  const canConfirm = payment.method === "upi" && (payment.status === "submitted" || (role === "admin" && payment.status === "pending"));
  const approvedRefunds = payment.refunds.filter((r) => r.status === "approved");

  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-base font-semibold">Payment</h3>
        <StatusBadge status={payment.status} />
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {payment.method === "upi" ? "UPI to your account" : payment.method === "cod" ? "Cash on delivery (marked paid when delivered)" : payment.method.toUpperCase()} · {formatInr(payment.amount)}
      </p>

      {payment.status === "submitted" ? (
        <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Customer reports paying. Check that <strong>{formatInr(payment.amount)}</strong> with UPI ref <span className="font-mono">{payment.reference}</span> arrived in {role === "merchant" ? "your" : "the shop's"} account before confirming.
        </div>
      ) : null}
      {payment.method === "upi" && payment.status === "pending" && role === "merchant" ? (
        <p className="mt-3 text-xs text-muted-foreground">Waiting for the customer to pay and report the UPI reference. Hand over the order only after you confirm payment.</p>
      ) : null}

      {canConfirm ? (
        <div className="mt-3 space-y-2">
          {role === "admin" ? (
            <Input placeholder={payment.status === "pending" ? "Note (required): how was it verified?" : "Note (optional)"} value={note} onChange={(e) => setNote(e.target.value)} />
          ) : null}
          <Button className="w-full" disabled={busy} onClick={() => void act(() => paymentService.confirmPayment(orderId, note.trim() || undefined), "Payment confirmed")}>
            Money received: confirm
          </Button>
          {payment.status === "submitted" ? (
            <div className="flex gap-2">
              <Input placeholder="Why not? e.g. not in account" value={reason} onChange={(e) => setReason(e.target.value)} />
              <Button variant="outline" className="shrink-0 text-destructive" disabled={busy || reason.trim().length < 3}
                onClick={() => void act(() => paymentService.rejectPayment(orderId, reason.trim()), "Customer asked to check and resubmit")}>
                Not received
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {approvedRefunds.length ? (
        <div className="mt-4 space-y-2 border-t pt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Refunds to send</p>
          {approvedRefunds.map((r) => (
            <div key={r.id} className="space-y-2 rounded-lg border p-2 text-xs">
              <p>Send <strong>{formatInr(r.amount)}</strong> back to the customer, then record the reference.</p>
              <div className="flex gap-2">
                <Input placeholder="Refund reference" value={refundRefs[r.id] ?? ""} onChange={(e) => setRefundRefs((m) => ({ ...m, [r.id]: e.target.value }))} />
                <Button size="sm" className="shrink-0" disabled={busy} onClick={() => void sendRefund(r.id)}>Mark sent</Button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <RefundList payment={payment} />
      <PaymentHistory payment={payment} />
      {role === "admin" ? (
        <p className="mt-3 text-[11px] text-muted-foreground"><ExternalLink className="mr-1 inline h-3 w-3" />Refund decisions are made on the Refunds page.</p>
      ) : null}
    </Card>
  );
}
