"use client";

import { use } from "react";
import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import { useAsync } from "@/hooks/use-async";
import { paymentService } from "@/services/payment.service";
import { ErrorState } from "@/components/shared/error-state";
import { Button } from "@/components/ui/button";
import { formatDateTime, formatInr } from "@/lib/format";

/** Payment receipt generated from OneClick's own records. Use the browser's print dialog to save it as PDF. */
export default function ReceiptPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = use(params);
  const { data: r, loading, error } = useAsync(() => paymentService.getReceipt(orderId), [orderId]);

  if (loading && !r) return <div className="page-wrap py-12 text-sm text-muted-foreground">Loading receipt…</div>;
  if (error || !r) {
    return (
      <div className="page-wrap py-12">
        <ErrorState message={error ?? "Receipt unavailable"} />
        <div className="mt-4 text-center"><Button asChild variant="outline"><Link href={`/orders/${orderId}`}>Back to order</Link></Button></div>
      </div>
    );
  }

  return (
    <div className="page-wrap max-w-2xl py-8">
      <div className="mb-6 flex items-center justify-between print:hidden">
        <Link href={`/orders/${orderId}`} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Back to order
        </Link>
        <Button size="sm" variant="outline" className="gap-2" onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> Print / save as PDF
        </Button>
      </div>

      <article className="rounded-2xl border bg-card p-6 text-sm shadow-card print:border-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
          <div>
            <h1 className="font-display text-2xl font-semibold">Payment receipt</h1>
            <p className="text-muted-foreground">{r.receiptNumber} · issued {formatDateTime(r.issuedAt)}</p>
          </div>
          <div className="text-right">
            <p className="font-semibold">{r.shop.legalName}</p>
            <p className="text-xs text-muted-foreground">{r.shop.address}</p>
            <p className="text-xs text-muted-foreground">Phone {r.shop.phone}</p>
            {r.shop.gstNumber ? <p className="text-xs text-muted-foreground">GSTIN {r.shop.gstNumber}</p> : null}
          </div>
        </header>

        <section className="grid gap-2 border-b py-4 sm:grid-cols-2">
          <p><span className="text-muted-foreground">Billed to:</span> {r.customer.name} ({r.customer.phone})</p>
          <p className="sm:text-right"><span className="text-muted-foreground">Order:</span> {r.orderNumber} · {formatDateTime(r.orderedAt)}</p>
        </section>

        <table className="mt-4 w-full">
          <thead>
            <tr className="border-b text-left text-xs uppercase text-muted-foreground">
              <th className="py-2">Item</th><th className="py-2 text-right">Qty</th><th className="py-2 text-right">Price</th><th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {r.items.map((i, idx) => (
              <tr key={idx} className="border-b">
                <td className="py-2">{i.name} <span className="text-xs text-muted-foreground">({i.unit})</span></td>
                <td className="py-2 text-right">{i.quantity}</td>
                <td className="py-2 text-right">{formatInr(i.unitPrice)}</td>
                <td className="py-2 text-right">{formatInr(i.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="ml-auto mt-4 w-full max-w-xs space-y-1">
          <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd>{formatInr(r.subtotal)}</dd></div>
          {r.discount > 0 ? <div className="flex justify-between"><dt className="text-muted-foreground">Discount{r.couponCode ? ` (${r.couponCode})` : ""}</dt><dd>−{formatInr(r.discount)}</dd></div> : null}
          <div className="flex justify-between"><dt className="text-muted-foreground">Delivery fee</dt><dd>{formatInr(r.deliveryFee)}</dd></div>
          <div className="flex justify-between border-t pt-1 font-semibold"><dt>Total paid</dt><dd>{formatInr(r.total)}</dd></div>
        </dl>

        <section className="mt-6 rounded-xl bg-muted/50 p-3 text-xs">
          <p>
            Paid by <strong className="uppercase">{r.payment.method === "cod" ? "cash" : r.payment.method}</strong>
            {r.payment.reference ? <> · UPI ref <span className="font-mono">{r.payment.reference}</span></> : null}
            {r.payment.confirmedAt ? <> · confirmed {formatDateTime(r.payment.confirmedAt)}</> : null}
          </p>
          {r.refunds.map((f, i) => (
            <p key={i} className="mt-1">Refunded {formatInr(f.amount)}{f.reference ? <> · ref <span className="font-mono">{f.reference}</span></> : null}{f.processedAt ? <> · {formatDateTime(f.processedAt)}</> : null}</p>
          ))}
        </section>
        <p className="mt-4 text-center text-[11px] text-muted-foreground">This is a payment receipt generated by OneClick from the order record. It is not a tax invoice.</p>
      </article>
    </div>
  );
}
