"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { KeyRound } from "lucide-react";
import { authService } from "@/services/auth.service";
import { fieldErrors } from "@/lib/api-client";
import { Logo } from "@/components/shared/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { UserRole } from "@/types";
import { useFeatures } from "@/lib/features";

const PHONE = /^(\+?91)?[\s-]?[6-9]\d{4}[\s-]?\d{5}$/;
const HOME: Record<UserRole, string> = { admin: "/admin", merchant: "/merchant", customer: "/" };

/** Works for every account type: customers, shop owners and admins. */
export default function ForgotPasswordPage() {
  const router = useRouter();
  const features = useFeatures();
  const [step, setStep] = useState<"phone" | "reset">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    if (!PHONE.test(phone.trim())) return setErrors({ phone: "Enter your 10-digit mobile number" });
    setErrors({});
    setBusy(true);
    try {
      await authService.forgotPassword(phone.trim());
      setStep("reset");
      toast.success("If an account uses this number, a code has been sent to it");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send the code");
    } finally {
      setBusy(false);
    }
  }

  async function reset(e: React.FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!/^\d{6}$/.test(code)) local.code = "Enter the 6-digit code";
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) local.newPassword = "At least 8 characters, with a letter and a number";
    if (password !== confirm) local.confirm = "Passwords don't match";
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      const user = await authService.resetPassword(phone.trim(), code, password);
      toast.success("Password changed. You're signed in, and other devices were signed out.");
      router.push(HOME[user.role]);
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(err instanceof Error ? err.message : "Could not reset the password");
    } finally {
      setBusy(false);
    }
  }

  const err = (k: string) => (errors[k] ? <p className="text-xs text-destructive">{errors[k]}</p> : null);


  if (!features.otp) {
    return (
      <div className="page-wrap max-w-lg py-12">
        <Logo />
        <h1 className="mt-8 font-display text-3xl font-semibold">Reset your password</h1>
        <p className="mt-3 text-muted-foreground">
          Password reset needs a code sent by SMS, which isn&apos;t available in this preview. Please contact the OneClick team to reset it.
        </p>
        <p className="mt-6 text-sm"><Link className="text-primary" href="/login">Back to sign in</Link></p>
      </div>
    );
  }

  return (
    <div className="page-wrap max-w-md py-12">
      <Logo />
      <div className="mt-8 flex items-center gap-2">
        <KeyRound className="h-6 w-6 text-primary" />
        <h1 className="font-display text-3xl font-semibold">Reset your password</h1>
      </div>

      {step === "phone" ? (
        <form className="mt-6 space-y-4" onSubmit={(e) => void sendCode(e)} noValidate>
          <p className="text-sm text-muted-foreground">Enter the mobile number of your account. We&apos;ll send a 6-digit code to it.</p>
          <div className="space-y-1.5">
            <Label htmlFor="phone">Mobile number</Label>
            <Input id="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} />
            {err("phone")}
          </div>
          <Button className="w-full" disabled={busy}>{busy ? "Sending..." : "Send code"}</Button>
        </form>
      ) : (
        <form className="mt-6 space-y-4" onSubmit={(e) => void reset(e)} noValidate>
          <p className="text-sm text-muted-foreground">Enter the code sent to <span className="font-medium text-foreground">{phone}</span> and choose a new password.</p>
          <div className="space-y-1.5">
            <Label htmlFor="code">Code</Label>
            <Input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
            {err("code")}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="newPassword">New password</Label>
            <Input id="newPassword" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            {errors.newPassword ? err("newPassword") : <p className="text-xs text-muted-foreground">At least 8 characters, with a letter and a number.</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="confirm">Confirm new password</Label>
            <Input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            {err("confirm")}
          </div>
          <Button className="w-full" disabled={busy}>{busy ? "Saving..." : "Set new password"}</Button>
          <div className="flex justify-between text-sm">
            <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => setStep("phone")}>Change number</button>
            <button type="button" className="text-primary" disabled={busy} onClick={() => void sendCode()}>Resend code</button>
          </div>
        </form>
      )}

      <p className="mt-6 text-sm text-muted-foreground">
        Remembered it? <Link className="text-primary" href="/login">Back to sign in</Link>
      </p>
    </div>
  );
}
