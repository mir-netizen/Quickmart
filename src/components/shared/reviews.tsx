"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { useAsync } from "@/hooks/use-async";
import { reviewService } from "@/services/review.service";
import { syncShops } from "@/services/sync";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

function Stars({ value, size = "h-4 w-4" }: { value: number; size?: string }) {
  return (
    <span className="inline-flex" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} aria-hidden className={cn(size, n <= value ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40")} />)}
    </span>
  );
}

/** Reviews of a shop, newest first. */
export function ShopReviews({ shopId }: { shopId: string }) {
  const { data, loading } = useAsync(() => reviewService.forShop(shopId), [shopId]);
  if (loading && !data) return null;
  return (
    <section className="mt-10">
      <h2 className="font-display text-2xl font-semibold">Reviews</h2>
      {!data?.length ? (
        <p className="mt-2 text-sm text-muted-foreground">No reviews yet. Customers can review an order once it has been delivered.</p>
      ) : (
        <ul className="mt-4 grid gap-3 md:grid-cols-2">
          {data.map((r) => (
            <li key={r.id} className="rounded-2xl border bg-card p-4 shadow-card">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{r.customerName}</span>
                <Stars value={r.rating} />
              </div>
              {r.comment ? <p className="mt-2 text-sm text-muted-foreground">{r.comment}</p> : null}
              <p className="mt-2 text-xs text-muted-foreground">{formatDateTime(r.createdAt)}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Rate a delivered order (once). Shows the review afterwards. */
export function OrderReview({ orderId }: { orderId: string }) {
  const { data: mine, loading, setData } = useAsync(() => reviewService.forMyOrder(orderId), [orderId]);
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  if (loading && mine === null) return null;

  if (mine) {
    return (
      <Card className="p-5">
        <h3 className="font-display text-base font-semibold">Your review</h3>
        <div className="mt-2"><Stars value={mine.rating} size="h-5 w-5" /></div>
        {mine.comment ? <p className="mt-2 text-sm text-muted-foreground">{mine.comment}</p> : null}
      </Card>
    );
  }

  async function submit() {
    if (!rating) return void toast.error("Choose a rating from 1 to 5 stars");
    setBusy(true);
    try {
      setData(await reviewService.create(orderId, rating, comment.trim()));
      toast.success("Thanks for your review!");
      void syncShops(); // the shop's rating changed
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save your review");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-5">
      <h3 className="font-display text-base font-semibold">Rate this order</h3>
      <div className="mt-3 flex gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
            onMouseEnter={() => setHover(n)}
            onMouseLeave={() => setHover(0)}
            onClick={() => setRating(n)}
          >
            <Star className={cn("h-7 w-7", n <= (hover || rating) ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40")} />
          </button>
        ))}
      </div>
      <Textarea className="mt-3" rows={3} maxLength={1000} placeholder="Tell others about the shop (optional)" aria-label="Comment" value={comment} onChange={(e) => setComment(e.target.value)} />
      <Button className="mt-3" disabled={busy} onClick={() => void submit()}>{busy ? "Saving..." : "Submit review"}</Button>
    </Card>
  );
}
