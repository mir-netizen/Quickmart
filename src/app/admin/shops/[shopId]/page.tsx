"use client";

import { use, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle, FileCheck, ShieldCheck, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { useStoreSnapshot } from "@/hooks/use-async";
import { adminService } from "@/services/admin.service";
import { PageHeader } from "@/components/ops/ops-shell";
import { StatusBadge } from "@/components/shared/status-badge";
import { ErrorState } from "@/components/shared/error-state";
import { SecureFileButton } from "@/components/shared/secure-file";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/format";

/** Must match the server rule: a shop can't be approved until these are verified. */
const REQUIRED_DOCUMENTS = ["FSSAI", "PAN"];

export default function AdminShopDetailPage({ params }: { params: Promise<{ shopId: string }> }) {
  const { shopId } = use(params);
  const store = useStoreSnapshot();
  const shop = store.shops.find((s) => s.id === shopId);
  const [busy, setBusy] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [docReasons, setDocReasons] = useState<Record<string, string>>({});

  if (!shop) {
    return (
      <div className="py-12">
        <ErrorState message="Shop not found." />
        <div className="mt-4"><Button asChild variant="outline"><Link href="/admin/shops">Back to shops</Link></Button></div>
      </div>
    );
  }

  const owner = store.users.find((u) => u.id === shop.ownerId);
  // Demo mode: documents are optional. Production always requires them (the server enforces this either way).
  const documentsRequired = shop.documentsRequired !== false;
  const unverified = documentsRequired
    ? REQUIRED_DOCUMENTS.filter((t) => !shop.documents.some((d) => d.type === t && d.status === "verified"))
    : [];

  async function run(key: string, fn: () => Promise<unknown>, done: string) {
    setBusy(key);
    try {
      await fn();
      toast.success(done);
      setReason("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <Link href="/admin/shops" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to shops
      </Link>

      <PageHeader
        title={shop.name}
        description={`${shop.address}, ${shop.city} ${shop.pincode}`}
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Shops", href: "/admin/shops" }, { label: shop.name }]}
        actions={<StatusBadge status={shop.status} />}
      />

      <Card className="p-5">
        <h3 className="font-display text-base font-semibold">Decision</h3>
        {shop.rejectionReason ? <p className="mt-2 rounded-lg bg-destructive/10 p-2 text-sm text-destructive">Current reason: {shop.rejectionReason}</p> : null}

        {shop.status === "draft" ? (
          <p className="mt-2 text-sm text-muted-foreground">The merchant hasn&apos;t submitted this shop for review yet.</p>
        ) : null}
        {shop.status === "rejected" ? (
          <p className="mt-2 text-sm text-muted-foreground">Waiting for the merchant to fix the issues and resubmit.</p>
        ) : null}

        {shop.status === "pending" || shop.status === "suspended" ? (
          <div className="mt-3 space-y-3">
            {unverified.length ? (
              <p className="text-sm text-amber-800">Verify {unverified.join(" and ")} below before approving.</p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button className="gap-1.5 bg-emerald-600 hover:bg-emerald-700" disabled={unverified.length > 0 || busy !== null}
                onClick={() => void run("approve", () => adminService.approveShop(shop.id), `${shop.name} is approved and live`)}>
                <CheckCircle className="h-4 w-4" /> {shop.status === "suspended" ? "Re-approve shop" : "Approve shop"}
              </Button>
            </div>
          </div>
        ) : null}

        {shop.status === "pending" || shop.status === "active" ? (
          <div className="mt-4 flex flex-col gap-2 border-t pt-4 sm:flex-row">
            <Input placeholder={shop.status === "pending" ? "Reason for rejection (sent to the merchant)" : "Reason for suspension (sent to the merchant)"} value={reason} onChange={(e) => setReason(e.target.value)} />
            {shop.status === "pending" ? (
              <Button variant="outline" className="shrink-0 text-destructive" disabled={reason.trim().length < 3 || busy !== null}
                onClick={() => void run("reject", () => adminService.rejectShop(shop.id, reason.trim()), "Application rejected; merchant notified")}>
                Reject application
              </Button>
            ) : (
              <Button variant="outline" className="shrink-0 text-destructive" disabled={reason.trim().length < 3 || busy !== null}
                onClick={() => void run("suspend", () => adminService.suspendShop(shop.id, reason.trim()), "Shop suspended; merchant notified")}>
                Suspend shop
              </Button>
            )}
          </div>
        ) : null}
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="p-6">
          <div className="flex items-center gap-3 border-b pb-3">
            <ShieldCheck className="h-5 w-5 text-primary" />
            <div>
              <h3 className="font-display text-base font-semibold">Documents</h3>
              <p className="text-xs text-muted-foreground">
                Open each file, then verify it or reject it with a reason.{" "}
                {documentsRequired ? `Required before approval: ${REQUIRED_DOCUMENTS.join(", ")}.` : "Optional during the demo (required in production)."}
              </p>
            </div>
          </div>
          <div className="mt-4 space-y-3">
            {shop.documents.length === 0 ? <p className="text-sm text-muted-foreground">No documents uploaded yet.</p> : null}
            {shop.documents.map((doc) => (
              <div key={doc.id} className="rounded-xl border p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <FileCheck className="h-5 w-5 text-primary" />
                    <div>
                      <p className="text-sm font-medium">{doc.name} {documentsRequired && REQUIRED_DOCUMENTS.includes(doc.type) ? <span className="text-destructive">*</span> : null}</p>
                      <p className="text-xs text-muted-foreground">{doc.uploadedAt ? `Uploaded ${formatDateTime(doc.uploadedAt)}` : doc.type}</p>
                    </div>
                  </div>
                  <StatusBadge status={doc.status} />
                </div>
                {doc.notes ? <p className="mt-2 text-xs text-destructive">Rejected: {doc.notes}</p> : null}
                {!doc.hasFile ? (
                  <p className="mt-2 text-xs text-muted-foreground">No file attached (demo data). The merchant must upload one before it can be reviewed.</p>
                ) : (
                  <div className="mt-3 space-y-2">
                    <div className="flex flex-wrap gap-2">
                      <SecureFileButton path={`/shops/documents/${doc.id}/file`} />
                      {doc.status !== "verified" ? (
                        <Button size="sm" disabled={busy !== null} onClick={() => void run(`v-${doc.id}`, () => adminService.verifyDocument(doc.id), `${doc.name} verified`)}>Verify</Button>
                      ) : null}
                    </div>
                    {doc.status !== "rejected" ? (
                      <div className="flex gap-2">
                        <Input className="h-8" placeholder="Reason to reject" value={docReasons[doc.id] ?? ""} onChange={(e) => setDocReasons((m) => ({ ...m, [doc.id]: e.target.value }))} />
                        <Button size="sm" variant="outline" className="h-8 shrink-0 text-destructive" disabled={busy !== null || (docReasons[doc.id] ?? "").trim().length < 3}
                          onClick={() => void run(`r-${doc.id}`, () => adminService.rejectDocument(doc.id, (docReasons[doc.id] ?? "").trim()), `${doc.name} rejected; merchant notified`)}>
                          Reject
                        </Button>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>

        <div className="space-y-6">
          <Card className="space-y-3 p-6 text-sm">
            <h3 className="border-b pb-2 font-display text-base font-semibold">Shop details</h3>
            {shop.description ? <p className="text-muted-foreground">{shop.description}</p> : null}
            <Row label="Phone" value={shop.phone} />
            <Row label="Hours" value={`${shop.hours.open} – ${shop.hours.close}`} />
            <Row label="Delivery radius" value={`${shop.deliveryRadiusKm} km`} />
            <Row label="Accepts UPI" value={shop.acceptsUpi ? "Yes" : "Not set up"} />
            <Row label="Submitted" value={shop.status === "draft" ? "Not yet" : formatDateTime(shop.submittedAt)} />
          </Card>
          <Card className="p-6">
            <div className="flex items-center gap-3 border-b pb-3">
              <UserCheck className="h-5 w-5 text-primary" />
              <h3 className="font-display text-base font-semibold">Owner</h3>
            </div>
            <div className="mt-4 space-y-2 text-sm">
              <Row label="Name" value={owner?.name ?? "Merchant"} />
              <Row label="Email" value={owner?.email || "—"} />
              <Row label="Phone" value={owner?.phone ?? "—"} />
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b pb-2 last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium text-foreground">{value}</span>
    </div>
  );
}
