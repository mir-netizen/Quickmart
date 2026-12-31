"use client";

import { useState } from "react";
import { CheckCircle2, CircleDashed, FileText, Lock, QrCode, Send, Store } from "lucide-react";
import { toast } from "sonner";
import { useAsync } from "@/hooks/use-async";
import { shopSetupService } from "@/services/shop-setup.service";
import { fieldErrors } from "@/lib/api-client";
import { PageHeader } from "@/components/ops/ops-shell";
import { StatusBadge } from "@/components/shared/status-badge";
import { SecureFileButton, SecureImage } from "@/components/shared/secure-file";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { DocumentType, ShopSetup } from "@/types";
import { useFeatures } from "@/lib/features";

const DOC_LABELS: Record<DocumentType, { title: string; hint: string }> = {
  FSSAI: { title: "FSSAI food licence", hint: "Registration or licence certificate" },
  PAN: { title: "PAN card", hint: "PAN of the business or owner" },
  GST: { title: "GST certificate", hint: "Only if you are GST-registered" },
  OTHER: { title: "Other document", hint: "Anything else that supports your application" },
};
const DOC_ORDER: DocumentType[] = ["FSSAI", "PAN", "GST", "OTHER"];
const MAX_BYTES = 5 * 1024 * 1024;

const STATUS_COPY: Record<string, string> = {
  draft: "Not submitted yet. Add your documents and UPI below, then submit in step 4. Customers can't see your shop yet.",
  pending: "Your shop is under review and hidden from customers. You can already add products and stock.",
  active: "Your shop is approved and live for customers.",
  rejected: "Your application needs changes. Fix what is listed and submit again.",
  suspended: "Your shop is suspended. Contact the platform for help.",
};

type Run = (key: string, fn: () => Promise<ShopSetup>, done: string) => Promise<void>;

export default function MerchantOnboardingPage() {
  const { data: setup, loading, error, setData } = useAsync(() => shopSetupService.getSetup(), []);
  const [busy, setBusy] = useState<string | null>(null);

  const run: Run = async (key, fn, done) => {
    setBusy(key);
    try {
      setData(await fn());
      toast.success(done);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  };

  if (loading && !setup) return <p className="p-8 text-sm text-muted-foreground">Loading your shop setup…</p>;
  if (error || !setup) return <p className="p-8 text-sm text-destructive">{error ?? "Could not load your shop setup"}</p>;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shop setup"
        description="Three steps before customers can order from you: your shop details, your documents, and how customers pay you."
        crumbs={[{ label: "Merchant", href: "/merchant" }, { label: "Shop setup" }]}
      />

      {/* Step 1 */}
      {!setup.shop ? (
        <CreateShopForm onCreated={setData} />
      ) : (
        <StatusCard setup={setup} />
      )}

      {/* Step 2 */}
      <DocumentsCard setup={setup} busy={busy} run={run} />

      {/* Step 3 */}
      <PaymentSettingsCard key={setup.shop?.id ?? "none"} setup={setup} busy={busy} run={run} />

      {/* Step 4: always last */}
      <SubmitCard setup={setup} busy={busy} run={run} />
    </div>
  );
}

function StepTitle({ n, icon, title, subtitle, locked }: { n: number; icon: React.ReactNode; title: string; subtitle: string; locked?: boolean }) {
  return (
    <div className="flex items-start gap-3 border-b pb-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{n}</span>
      <div className="flex-1">
        <h2 className="flex items-center gap-2 font-display text-base font-semibold">{icon} {title}</h2>
        <p className="text-xs text-muted-foreground">{subtitle}</p>
      </div>
      {locked ? <span className="flex items-center gap-1 text-xs text-muted-foreground"><Lock className="h-3.5 w-3.5" /> After step 1</span> : null}
    </div>
  );
}

function StatusCard({ setup }: { setup: ShopSetup }) {
  const shop = setup.shop!;
  return (
    <Card className="p-5">
      <StepTitle n={1} icon={<Store className="h-4 w-4 text-primary" />} title="Your shop" subtitle="Created. Edit details anytime under Shop Profile." />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="font-display text-xl font-semibold">{shop.name}</p>
        <StatusBadge status={shop.status} />
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{STATUS_COPY[shop.status]}</p>
      {shop.rejectionReason ? <p className="mt-2 rounded-lg bg-destructive/10 p-2 text-sm text-destructive">Reason: {shop.rejectionReason}</p> : null}
    </Card>
  );
}

/** Step 4, the LAST step: submit only after documents and UPI have been dealt with. */
function SubmitCard({ setup, busy, run }: { setup: ShopSetup; busy: string | null; run: Run }) {
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const { uploads } = useFeatures();
  const shop = setup.shop;
  const status = shop?.status;
  const canAct = Boolean(shop) && (status === "draft" || status === "rejected");
  const uploaded = setup.documents.filter((d) => d.hasFile);
  const upiReady = Boolean(setup.paymentSettings && (setup.paymentSettings.upiId || setup.paymentSettings.hasQr));
  const checklist = [
    { done: Boolean(shop), label: "Shop details created" },
    uploads ? { done: uploaded.length > 0, label: uploaded.length ? `${uploaded.length} document(s) uploaded` : setup.documentsRequired ? "Upload FSSAI and PAN" : "Documents uploaded (optional in the demo)" } : { done: true, label: "Documents (not needed in this preview)" },
    { done: upiReady, label: upiReady ? "UPI set up" : "UPI set up (optional; customers pay cash without it)" },
  ];

  function submit() {
    // In the demo documents are optional, but submitting without any deserves a second look.
    if (uploads && !uploaded.length && !confirmEmpty) {
      setConfirmEmpty(true);
      return;
    }
    setConfirmEmpty(false);
    void run("submit", () => shopSetupService.submitForReview(), "Submitted for review");
  }

  return (
    <Card className={`p-5 ${shop ? "" : "opacity-70"}`}>
      <StepTitle n={4} icon={<Send className="h-4 w-4 text-primary" />} title="Review & submit" subtitle="Send your shop to the platform for approval. Do this last, after your documents and UPI." locked={!shop} />
      <ul className="mt-4 space-y-1.5 text-sm">
        {checklist.map((c) => (
          <li key={c.label} className="flex items-center gap-2">
            {c.done ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <CircleDashed className="h-4 w-4 text-amber-600" />} {c.label}
          </li>
        ))}
      </ul>
      {setup.missing.length && canAct && setup.documentsRequired ? (
        <p className="mt-3 text-xs text-destructive">Still needed: {setup.missing.join("; ")}</p>
      ) : null}

      {status === "pending" ? <p className="mt-4 text-sm text-muted-foreground">Submitted. An admin is reviewing your shop.</p> : null}
      {status === "active" ? <p className="mt-4 text-sm text-emerald-700">Approved. Your shop is live.</p> : null}

      {canAct ? (
        <div className="mt-4 space-y-2">
          {confirmEmpty ? (
            <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
              You haven&apos;t uploaded any documents. That&apos;s allowed in the demo, but real shops will need FSSAI and PAN. Submit anyway?
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button className="gap-2" disabled={!setup.canSubmit || busy === "submit"} onClick={submit}>
              <Send className="h-4 w-4" /> {busy === "submit" ? "Submitting..." : confirmEmpty ? "Yes, submit without documents" : status === "rejected" ? "Resubmit for review" : "Submit for review"}
            </Button>
            {confirmEmpty ? <Button variant="outline" onClick={() => setConfirmEmpty(false)}>Upload documents first</Button> : null}
          </div>
        </div>
      ) : null}
    </Card>
  );
}

function DocumentsCard({ setup, busy, run }: { setup: ShopSetup; busy: string | null; run: Run }) {
  const { uploads } = useFeatures();
  const locked = !setup.shop;
  const suspended = setup.shop?.status === "suspended";
  return (
    <Card className={`p-5 ${locked ? "opacity-70" : ""}`}>
      <StepTitle
        n={2}
        icon={<FileText className="h-4 w-4 text-primary" />}
        title="Documents"
        subtitle={!uploads
          ? "Document upload isn't available in this preview. Shops are reviewed without documents; FSSAI and PAN will be required at launch."
          : setup.documentsRequired
          ? "FSSAI and PAN are required and must be verified before you can sell. PDF, JPG, PNG or WEBP, up to 5 MB."
          : "Optional for now (demo). FSSAI and PAN will be required before going live. PDF, JPG, PNG or WEBP, up to 5 MB."}
        locked={locked}
      />
      {setup.shop?.status === "active" ? (
        <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
          Your shop is live. Uploading a new or replacement document takes it offline until an admin verifies the document.
        </p>
      ) : null}
      {setup.shop?.status === "pending" && setup.shop.rejectionReason ? (
        <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">{setup.shop.rejectionReason}. It goes back online automatically once verified.</p>
      ) : null}
      {uploads ? (
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {DOC_ORDER.map((type) => {
          const doc = setup.documents.find((d) => d.type === type);
          const mandatory = setup.documentsRequired && setup.requiredDocuments.includes(type);
          const tag = mandatory ? "Required" : setup.requiredDocuments.includes(type) ? "Optional (required at launch)" : "Optional";
          return (
            <div key={type} className="rounded-xl border p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">{DOC_LABELS[type].title}</p>
                  <p className="text-xs text-muted-foreground">{DOC_LABELS[type].hint}</p>
                  <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-medium ${mandatory ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground"}`}>{tag}</span>
                </div>
                {doc?.hasFile ? <StatusBadge status={doc.status} /> : <span className="text-xs text-muted-foreground">Not uploaded</span>}
              </div>
              {doc?.status === "rejected" && doc.notes ? <p className="mt-2 text-xs text-destructive">Rejected: {doc.notes}</p> : null}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {doc?.hasFile ? <SecureFileButton path={`/shops/documents/${doc.id}/file`} /> : null}
                <FilePicker
                  label={doc?.hasFile ? "Replace" : "Upload"}
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  disabled={locked || suspended || busy === `doc-${type}`}
                  onFile={(file) => {
                    if (setup.shop?.status === "active" && !window.confirm("Your shop will be offline until an admin verifies this document. Continue?")) return;
                    void run(`doc-${type}`, () => shopSetupService.uploadDocument(type, file), `${DOC_LABELS[type].title} uploaded`);
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
      ) : null}
    </Card>
  );
}

function FilePicker({ label, accept, disabled, onFile }: { label: string; accept: string; disabled?: boolean; onFile: (f: File) => void }) {
  return (
    <label className={`inline-flex h-9 items-center rounded-md border px-3 text-sm ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-muted"}`}>
      {label}
      <input
        type="file"
        accept={accept}
        className="hidden"
        disabled={disabled}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          if (file.size > MAX_BYTES) {
            toast.error("File is larger than 5 MB");
            return;
          }
          onFile(file);
        }}
      />
    </label>
  );
}

function PaymentSettingsCard({ setup, busy, run }: { setup: ShopSetup; busy: string | null; run: Run }) {
  const [upiId, setUpiId] = useState(setup.paymentSettings?.upiId ?? "");
  const [displayName, setDisplayName] = useState(setup.paymentSettings?.displayName ?? "");
  const [qrVersion, setQrVersion] = useState(0);
  const { uploads } = useFeatures();
  const locked = !setup.shop;

  return (
    <Card className={`p-5 ${locked ? "opacity-70" : ""}`}>
      <StepTitle
        n={3}
        icon={<QrCode className="h-4 w-4 text-primary" />}
        title="UPI payments (optional)"
        subtitle="Customers pay you directly by UPI. Without a UPI ID or QR code, customers can only pay cash on delivery."
        locked={locked}
      />
      <div className="mt-4 grid gap-6 md:grid-cols-2">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run("upi", () => shopSetupService.savePaymentSettings({ upiId: upiId.trim(), displayName: displayName.trim() || undefined }), "UPI details saved");
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="upiId">UPI ID</Label>
            <Input id="upiId" placeholder="yourshop@okaxis" disabled={locked} value={upiId} onChange={(e) => setUpiId(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="payee">Name customers will see (optional)</Label>
            <Input id="payee" placeholder={setup.shop?.name ?? "Your shop name"} disabled={locked} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </div>
          <Button type="submit" disabled={locked || busy === "upi" || upiId.trim().length < 5}>{busy === "upi" ? "Saving..." : "Save UPI details"}</Button>
        </form>
        {!uploads ? (
          <p className="text-xs text-muted-foreground">QR code upload isn&apos;t available in this preview. Customers pay using your UPI ID.</p>
        ) : (
        <div className="space-y-3">
          <p className="text-sm font-medium">UPI QR code</p>
          {setup.shop && setup.paymentSettings?.hasQr ? (
            <SecureImage key={qrVersion} path={`/shops/${setup.shop.id}/payment-qr?v=${qrVersion}`} alt="Your UPI QR code" className="h-40 w-40 rounded-lg border bg-white object-contain p-2" />
          ) : (
            <p className="text-xs text-muted-foreground">No QR uploaded. A screenshot of your UPI app&apos;s &quot;Receive money&quot; QR works (PNG, JPG or WEBP).</p>
          )}
          <div className="flex gap-2">
            <FilePicker
              label={setup.paymentSettings?.hasQr ? "Replace QR" : "Upload QR"}
              accept="image/png,image/jpeg,image/webp"
              disabled={locked || busy === "qr"}
              onFile={(file) => void run("qr", async () => { const s = await shopSetupService.uploadQr(file); setQrVersion((v) => v + 1); return s; }, "QR code uploaded")}
            />
            {setup.paymentSettings?.hasQr ? (
              <Button variant="ghost" size="sm" disabled={busy === "qr"} onClick={() => void run("qr", () => shopSetupService.removeQr(), "QR code removed")}>Remove</Button>
            ) : null}
          </div>
        </div>
        )}
      </div>
    </Card>
  );
}

const FIELDS: { k: "name" | "phone" | "address" | "city" | "state" | "pincode" | "open" | "close" | "radius"; apiKey: string; label: string; placeholder?: string; type?: string; inputMode?: "numeric" | "tel" }[] = [
  { k: "name", apiKey: "name", label: "Shop name", placeholder: "e.g. Sharma General Store" },
  { k: "phone", apiKey: "phone", label: "Shop phone", placeholder: "98765 43210", type: "tel", inputMode: "tel" },
  { k: "address", apiKey: "address", label: "Street address", placeholder: "Shop no., street, area" },
  { k: "city", apiKey: "city", label: "City", placeholder: "Bangalore" },
  { k: "state", apiKey: "state", label: "State (optional)", placeholder: "Karnataka" },
  { k: "pincode", apiKey: "pincode", label: "Pincode", placeholder: "560038", inputMode: "numeric" },
  { k: "open", apiKey: "hours.open", label: "Opens at", type: "time" },
  { k: "close", apiKey: "hours.close", label: "Closes at", type: "time" },
  { k: "radius", apiKey: "deliveryRadiusKm", label: "Delivery radius (km, 1-25)", type: "number" },
];

/** Same rules as the server, so most mistakes are shown before anything is sent. */
function checkLocally(f: Record<string, string>): Record<string, string> {
  const e: Record<string, string> = {};
  const digits = f.phone.replace(/\D/g, "");
  const phone = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits.length === 11 && digits.startsWith("0") ? digits.slice(1) : digits;
  if (f.name.trim().length < 2) e.name = "Enter the shop name";
  if (!/^\d{10}$/.test(phone)) e.phone = "Enter a 10-digit phone number";
  if (f.address.trim().length < 5) e.address = "Enter the full street address";
  if (f.city.trim().length < 2) e.city = "Enter the city";
  if (!/^\d{6}$/.test(f.pincode.replace(/\s/g, ""))) e.pincode = "Enter a 6-digit pincode";
  const r = Number(f.radius);
  if (!Number.isFinite(r) || r < 1 || r > 25) e.deliveryRadiusKm = "Enter a radius from 1 to 25 km";
  return e;
}

function CreateShopForm({ onCreated }: { onCreated: (s: ShopSetup) => void }) {
  const [f, setF] = useState({ name: "", description: "", phone: "", address: "", city: "", state: "", pincode: "", open: "07:00", close: "22:00", radius: "4" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((v) => ({ ...v, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const local = checkLocally(f);
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      onCreated(await shopSetupService.createShop({
        name: f.name.trim(), description: f.description.trim() || undefined, phone: f.phone, address: f.address.trim(),
        city: f.city.trim(), state: f.state.trim() || undefined, pincode: f.pincode,
        deliveryRadiusKm: Number(f.radius), hours: { open: f.open, close: f.close },
      }));
      toast.success("Shop created. Next: upload your documents (step 2).");
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(err instanceof Error ? err.message : "Could not create the shop");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-6">
      <StepTitle n={1} icon={<Store className="h-4 w-4 text-primary" />} title="Create your shop" subtitle="Your shop stays hidden from customers until an admin approves it." />
      <form className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={(e) => void submit(e)} noValidate>
        {FIELDS.map((x) => (
          <div key={x.k} className="space-y-1.5">
            <Label htmlFor={x.k}>{x.label}</Label>
            <Input id={x.k} type={x.type ?? "text"} inputMode={x.inputMode} placeholder={x.placeholder} value={f[x.k]} onChange={set(x.k)}
              aria-invalid={Boolean(errors[x.apiKey])} className={errors[x.apiKey] ? "border-destructive" : undefined} />
            {errors[x.apiKey] ? <p className="text-xs text-destructive">{errors[x.apiKey]}</p> : null}
          </div>
        ))}
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="description">Description (optional)</Label>
          <Textarea id="description" rows={3} value={f.description} onChange={set("description")} />
          {errors.description ? <p className="text-xs text-destructive">{errors.description}</p> : null}
        </div>
        <div className="sm:col-span-2">
          <Button type="submit" disabled={busy} className="gap-2"><CheckCircle2 className="h-4 w-4" /> {busy ? "Creating..." : "Create shop"}</Button>
        </div>
      </form>
    </Card>
  );
}
