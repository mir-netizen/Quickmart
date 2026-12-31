"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { useAsync } from "@/hooks/use-async";
import { api } from "@/lib/api-client";
import { syncAllShops } from "@/services/sync";
import { PageHeader } from "@/components/ops/ops-shell";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/format";
import type { AdminAccountRequest } from "@/types";

const FILTERS = [
  { key: "open", label: "Waiting" },
  { key: "", label: "All" },
] as const;

/** Shop owners asking the platform to close their account. */
export default function AdminAccountRequestsPage() {
  const { data, loading, error, setData } = useAsync(() => api.get<AdminAccountRequest[]>("/admin/account-requests"), []);
  const [filter, setFilter] = useState<string>("open");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  async function act(id: string, action: "close-account" | "decline") {
    const note = (notes[id] ?? "").trim();
    if (action === "decline" && note.length < 3) return void toast.error("Write a short note for the owner first");
    setBusy(id);
    try {
      setData(await api.post<AdminAccountRequest[]>(`/admin/account-requests/${id}/${action}`, note ? { note } : {}));
      toast.success(action === "close-account" ? "Account closed and shop hidden from customers" : "Request declined; the owner was told why");
      setConfirming(null);
      if (action === "close-account") void syncAllShops();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(null);
    }
  }

  const rows = (data ?? []).filter((r) => !filter || r.status === filter);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Account requests"
        description="Shop owners can't delete their account themselves; they ask here. Closing is possible once their orders, pending payments and refunds are settled."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Account requests" }]}
      />
      <div className="flex gap-2">
        {FILTERS.map((f) => (
          <Button key={f.key} size="sm" variant={filter === f.key ? "default" : "outline"} onClick={() => setFilter(f.key)}>
            {f.label} ({(data ?? []).filter((r) => !f.key || r.status === f.key).length})
          </Button>
        ))}
      </div>

      {loading && !data ? <p className="text-sm text-muted-foreground">Loading…</p>
      : error ? <p className="text-sm text-destructive">{error}</p>
      : rows.length === 0 ? <EmptyState title="No requests" description={filter === "open" ? "Nobody is waiting for an answer." : "No shop owner has asked to close their account."} />
      : rows.map((r) => (
        <Card key={r.id} className="space-y-3 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-semibold">{r.user.name} {r.user.phone ? <span className="font-normal text-muted-foreground">· {r.user.phone}</span> : null}</p>
              <p className="text-xs text-muted-foreground">
                Sent {formatDateTime(r.createdAt)} · Shop{r.shops.length === 1 ? "" : "s"}:{" "}
                {r.shops.length ? r.shops.map((s, i) => (
                  <span key={s.id}>{i ? ", " : ""}<Link className="text-primary hover:underline" href={`/admin/shops/${s.id}`}>{s.name}</Link></span>
                )) : "none"}
              </p>
            </div>
            <StatusBadge status={r.status === "open" ? "pending" : r.status} />
          </div>
          <p className="rounded-lg bg-muted p-3 text-sm">{r.message}</p>
          {r.resolutionNote ? <p className="text-xs text-muted-foreground">Note: {r.resolutionNote}</p> : null}

          {r.status === "open" ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input aria-label="Note" placeholder="Note (required to decline, optional to close)" value={notes[r.id] ?? ""} onChange={(e) => setNotes((m) => ({ ...m, [r.id]: e.target.value }))} />
              <Button variant="outline" className="shrink-0" disabled={busy === r.id} onClick={() => void act(r.id, "decline")}>Decline</Button>
              {confirming === r.id ? (
                <>
                  <Button variant="destructive" className="shrink-0" disabled={busy === r.id} onClick={() => void act(r.id, "close-account")}>{busy === r.id ? "Closing..." : "Yes, close account"}</Button>
                  <Button variant="ghost" className="shrink-0" onClick={() => setConfirming(null)}>Cancel</Button>
                </>
              ) : (
                <Button variant="destructive" className="shrink-0" onClick={() => setConfirming(r.id)}>Close account</Button>
              )}
            </div>
          ) : null}
        </Card>
      ))}
    </div>
  );
}
