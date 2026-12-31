"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { KeyRound, Mail, Phone, Trash2 } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { accountService } from "@/services/account.service";
import { authService } from "@/services/auth.service";
import { fieldErrors } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFeatures } from "@/lib/features";

const STRONG = (p: string) => p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);
const PHONE = /^(\+?91)?[\s-]?[6-9]\d{4}[\s-]?\d{5}$/;

function Field({ id, label, error, ...props }: { id: string; label: string; error?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} {...props} className={error ? "border-destructive" : undefined} />
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

function Section({ icon, title, subtitle, children }: { icon: React.ReactNode; title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <Card className="p-6">
      <div className="flex items-center gap-3 border-b pb-3">
        <div className="rounded-xl bg-muted p-2 text-primary">{icon}</div>
        <div>
          <h2 className="font-display text-base font-semibold">{title}</h2>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
      </div>
      <div className="mt-4">{children}</div>
    </Card>
  );
}

/**
 * Password, email, phone and (for customers) account deletion. Every change asks for the current password.
 * Used on the customer, merchant and admin settings pages.
 */
export function AccountSecurity({ allowDelete }: { allowDelete: boolean }) {
  const features = useFeatures();
  const { user } = useAuth();
  const router = useRouter();

  // ── Password
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwErr, setPwErr] = useState<Record<string, string>>({});
  // ── Email
  const [email, setEmail] = useState(user?.email ?? "");
  const [emailPw, setEmailPw] = useState("");
  const [emailErr, setEmailErr] = useState<Record<string, string>>({});
  // ── Phone
  const [newPhone, setNewPhone] = useState("");
  const [phonePw, setPhonePw] = useState("");
  const [phoneCode, setPhoneCode] = useState("");
  const [pendingPhone, setPendingPhone] = useState<string | null>(null);
  const [phoneErr, setPhoneErr] = useState<Record<string, string>>({});
  // ── Delete
  const [delPw, setDelPw] = useState("");
  const [delConfirm, setDelConfirm] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  async function run<T>(key: string, fn: () => Promise<T>, setErr: (e: Record<string, string>) => void, done: (r: T) => void) {
    setBusy(key);
    try {
      done(await fn());
    } catch (err) {
      setErr(fieldErrors(err));
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <Section icon={<KeyRound className="h-5 w-5" />} title="Password" subtitle="Changing it signs you out on your other devices.">
        <form
          className="grid max-w-md gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const local: Record<string, string> = {};
            if (!pw.current) local.currentPassword = "Enter your current password";
            if (!STRONG(pw.next)) local.newPassword = "At least 8 characters, with a letter and a number";
            if (pw.next !== pw.confirm) local.confirm = "Passwords don't match";
            setPwErr(local);
            if (Object.keys(local).length) return;
            void run("pw", () => accountService.changePassword(pw.current, pw.next), setPwErr, () => {
              toast.success("Password changed");
              setPw({ current: "", next: "", confirm: "" });
            });
          }}
        >
          <Field id="pw-current" label="Current password" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} error={pwErr.currentPassword} />
          <Field id="pw-new" label="New password" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} error={pwErr.newPassword} />
          <Field id="pw-confirm" label="Confirm new password" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} error={pwErr.confirm} />
          <div><Button disabled={busy === "pw"}>{busy === "pw" ? "Saving..." : "Change password"}</Button></div>
        </form>
      </Section>

      <Section icon={<Mail className="h-5 w-5" />} title="Email" subtitle={user?.email ? `Current: ${user.email}` : "No email on your account (optional)."}>
        <form
          className="grid max-w-md gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const value = email.trim();
            if (value && !/^\S+@\S+\.\S+$/.test(value)) return setEmailErr({ email: "Enter a valid email" });
            if (!emailPw) return setEmailErr({ currentPassword: "Enter your current password" });
            setEmailErr({});
            void run("email", () => accountService.changeEmail(emailPw, value || null), setEmailErr, () => {
              toast.success(value ? "Email updated" : "Email removed");
              setEmailPw("");
            });
          }}
        >
          <Field id="email" label="Email (leave empty to remove)" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={emailErr.email} />
          <Field id="email-pw" label="Current password" type="password" autoComplete="current-password" value={emailPw} onChange={(e) => setEmailPw(e.target.value)} error={emailErr.currentPassword} />
          <div><Button disabled={busy === "email"}>{busy === "email" ? "Saving..." : "Save email"}</Button></div>
        </form>
      </Section>

      {/* Changing the number needs a code by SMS, which the feedback pilot does not have. */}
      {features.otp ? (
      <Section icon={<Phone className="h-5 w-5" />} title="Mobile number" subtitle={`Current: ${user?.phone ?? ""}. You sign in with this number; a code is sent to the new one to confirm it.`}>
        {pendingPhone ? (
          <form
            className="grid max-w-md gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!/^\d{6}$/.test(phoneCode)) return setPhoneErr({ code: "Enter the 6-digit code" });
              void run("phone", () => accountService.confirmPhoneChange(pendingPhone, phoneCode), setPhoneErr, (u) => {
                toast.success(`Mobile number changed to ${u.phone}`);
                setPendingPhone(null);
                setNewPhone("");
                setPhonePw("");
                setPhoneCode("");
              });
            }}
          >
            <p className="text-sm text-muted-foreground">Enter the code sent to <span className="font-medium text-foreground">{pendingPhone}</span>.</p>
            <Field id="phone-code" label="Code" inputMode="numeric" maxLength={6} value={phoneCode} onChange={(e) => setPhoneCode(e.target.value.replace(/\D/g, ""))} error={phoneErr.code} />
            <div className="flex gap-2">
              <Button disabled={busy === "phone"}>{busy === "phone" ? "Confirming..." : "Confirm new number"}</Button>
              <Button type="button" variant="outline" onClick={() => { setPendingPhone(null); setPhoneCode(""); }}>Cancel</Button>
            </div>
          </form>
        ) : (
          <form
            className="grid max-w-md gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const local: Record<string, string> = {};
              if (!PHONE.test(newPhone.trim())) local.newPhone = "Enter a valid 10-digit mobile number";
              if (!phonePw) local.currentPassword = "Enter your current password";
              setPhoneErr(local);
              if (Object.keys(local).length) return;
              void run("phone", () => accountService.requestPhoneChange(phonePw, newPhone.trim()), setPhoneErr, (r) => {
                setPendingPhone(r.phone);
                toast.success("Code sent to your new number");
              });
            }}
          >
            <Field id="new-phone" label="New mobile number" type="tel" inputMode="tel" placeholder="98765 43210" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} error={phoneErr.newPhone} />
            <Field id="phone-pw" label="Current password" type="password" autoComplete="current-password" value={phonePw} onChange={(e) => setPhonePw(e.target.value)} error={phoneErr.currentPassword} />
            <div><Button disabled={busy === "phone"}>{busy === "phone" ? "Sending..." : "Send code to new number"}</Button></div>
          </form>
        )}
      </Section>
      ) : null}

      {allowDelete ? (
        <Card className="border-destructive/30 p-6">
          <div className="flex items-center gap-3 border-b pb-3">
            <div className="rounded-xl bg-destructive/10 p-2 text-destructive"><Trash2 className="h-5 w-5" /></div>
            <div>
              <h2 className="font-display text-base font-semibold text-destructive">Delete account</h2>
              <p className="text-xs text-muted-foreground">Erases your name, phone, email, password and addresses. Past orders stay in shop records as &quot;Deleted user&quot;. This cannot be undone.</p>
            </div>
          </div>
          <form
            className="mt-4 grid max-w-md gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!delPw) return toast.error("Enter your password");
              if (delConfirm !== "DELETE") return toast.error("Type DELETE to confirm");
              void run("delete", () => accountService.deleteAccount(delPw), () => undefined, async () => {
                await authService.logout().catch(() => undefined);
                toast.success("Your account has been deleted");
                router.push("/");
              });
            }}
          >
            <Field id="del-pw" label="Password" type="password" autoComplete="current-password" value={delPw} onChange={(e) => setDelPw(e.target.value)} />
            <Field id="del-confirm" label='Type "DELETE" to confirm' value={delConfirm} onChange={(e) => setDelConfirm(e.target.value)} />
            <div><Button variant="destructive" disabled={busy === "delete" || delConfirm !== "DELETE"}>{busy === "delete" ? "Deleting..." : "Delete my account"}</Button></div>
          </form>
        </Card>
      ) : null}
    </div>
  );
}
