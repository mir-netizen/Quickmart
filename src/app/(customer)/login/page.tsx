"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { Logo } from "@/components/shared/logo";
import { OtpForm } from "@/components/shared/otp-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api-client";
import { useFeatures } from "@/lib/features";

const passwordSchema = z.object({
  identifier: z.string().trim().min(3, "Enter your phone number or email"),
  password: z.string().min(1, "Enter your password"),
});
const phoneSchema = z.object({
  phone: z.string().trim().regex(/^(\+?91)?[\s-]?[6-9]\d{4}[\s-]?\d{5}$/, "Enter a valid 10-digit mobile number"),
});

type Mode = "password" | "otp-phone" | "otp-code";

export default function CustomerLoginPage() {
  const { login, requestOtp, verifyOtp } = useAuth();
  const features = useFeatures();
  const [mode, setMode] = useState<Mode>("password");
  const [otpPhone, setOtpPhone] = useState("");
  const [error, setError] = useState<string | null>(null);

  const passwordForm = useForm({ resolver: zodResolver(passwordSchema), defaultValues: { identifier: "", password: "" } });
  const phoneForm = useForm({ resolver: zodResolver(phoneSchema), defaultValues: { phone: "" } });

  return (
    <div className="page-wrap grid min-h-[80vh] items-center py-12 md:grid-cols-2 md:gap-16">
      <div>
        <Logo />
        <h1 className="mt-8 font-display text-4xl font-semibold">Welcome back</h1>
        <p className="mt-2 text-muted-foreground">Sign in to order from neighbourhood shops in minutes.</p>
      </div>
      <div className="rounded-3xl border bg-card p-6 shadow-card">
        {mode === "password" && (
          <form
            className="space-y-4"
            onSubmit={passwordForm.handleSubmit(async (values) => {
              setError(null);
              try {
                await login(values.identifier, values.password);
              } catch (err) {
                // Account exists but its phone was never confirmed: continue with the code that was just sent.
                if (err instanceof ApiError && err.code === "PHONE_NOT_VERIFIED") {
                  const phone = (err.details as { phone?: string } | undefined)?.phone;
                  if (phone) {
                    setOtpPhone(phone);
                    setMode("otp-code");
                    return;
                  }
                }
                setError(err instanceof Error ? err.message : "Unable to sign in");
              }
            })}
          >
            <div className="space-y-1.5">
              <Label htmlFor="identifier">Phone number or email</Label>
              <Input id="identifier" autoComplete="username" {...passwordForm.register("identifier")} />
              {passwordForm.formState.errors.identifier ? <p className="text-xs text-destructive">{passwordForm.formState.errors.identifier.message}</p> : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" autoComplete="current-password" {...passwordForm.register("password")} />
              {passwordForm.formState.errors.password ? <p className="text-xs text-destructive">{passwordForm.formState.errors.password.message}</p> : null}
            </div>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <Button className="w-full" type="submit" disabled={passwordForm.formState.isSubmitting}>
              {passwordForm.formState.isSubmitting ? "Signing in..." : "Sign in"}
            </Button>
            {features.otp ? (
              <>
                <p className="text-right text-sm"><Link className="text-primary" href="/forgot-password">Forgot password?</Link></p>
                <Button className="w-full" type="button" variant="outline" onClick={() => { setError(null); setMode("otp-phone"); }}>
                  Sign in with a one-time code instead
                </Button>
              </>
            ) : null}
          </form>
        )}

        {mode === "otp-phone" && (
          <form
            className="space-y-4"
            onSubmit={phoneForm.handleSubmit(async (values) => {
              setError(null);
              try {
                await requestOtp(values.phone);
                setOtpPhone(values.phone);
                setMode("otp-code");
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not send the code");
              }
            })}
          >
            <div className="space-y-1.5">
              <Label htmlFor="phone">Mobile number</Label>
              <Input id="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" {...phoneForm.register("phone")} />
              {phoneForm.formState.errors.phone ? <p className="text-xs text-destructive">{phoneForm.formState.errors.phone.message}</p> : null}
            </div>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <Button className="w-full" type="submit" disabled={phoneForm.formState.isSubmitting}>
              {phoneForm.formState.isSubmitting ? "Sending..." : "Send code"}
            </Button>
            <Button className="w-full" type="button" variant="ghost" onClick={() => { setError(null); setMode("password"); }}>
              Use password instead
            </Button>
          </form>
        )}

        {mode === "otp-code" && (
          <OtpForm
            phone={otpPhone}
            submitLabel="Verify and sign in"
            onVerify={(code) => verifyOtp(otpPhone, code)}
            onResend={() => requestOtp(otpPhone)}
            onBack={() => setMode("otp-phone")}
          />
        )}

        <p className="mt-4 text-center text-sm text-muted-foreground">
          New here? <Link className="text-primary" href="/register">Create an account</Link>
        </p>
      </div>
    </div>
  );
}
