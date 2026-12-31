"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Store } from "lucide-react";
import { OtpForm } from "@/components/shared/otp-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";

const schema = z.object({
  name: z.string().trim().min(2, "Enter your full name"),
  phone: z.string().trim().regex(/^(\+?91)?[\s-]?[6-9]\d{4}[\s-]?\d{5}$/, "Enter a valid 10-digit mobile number"),
  email: z.string().trim().email("Enter a valid email").optional().or(z.literal("")),
  password: z.string().min(8, "At least 8 characters").regex(/[A-Za-z]/, "Include a letter").regex(/\d/, "Include a number"),
});
type FormData = z.infer<typeof schema>;

const FIELDS: { name: keyof FormData; label: string; type: string; autoComplete: string; hint?: string }[] = [
  { name: "name", label: "Your full name (shop owner)", type: "text", autoComplete: "name" },
  { name: "phone", label: "Mobile number", type: "tel", autoComplete: "tel", hint: "We'll send a code to confirm it. You'll sign in with this number." },
  { name: "email", label: "Email (optional)", type: "email", autoComplete: "email" },
  { name: "password", label: "Password", type: "password", autoComplete: "new-password", hint: "At least 8 characters, with a letter and a number." },
];

export default function MerchantRegisterPage() {
  const { register: signup, requestOtp, verifyOtp } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [pendingPhone, setPendingPhone] = useState<string | null>(null);
  const form = useForm<FormData>({ resolver: zodResolver(schema), defaultValues: { name: "", phone: "", email: "", password: "" } });

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-md">
            <Store className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-3xl font-bold tracking-tight">{pendingPhone ? "Confirm your number" : "Register your shop"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Create your merchant account. You&apos;ll add your shop details and documents next.</p>
        </div>

        <Card className="p-6 shadow-card">
          {pendingPhone ? (
            <OtpForm
              phone={pendingPhone}
              submitLabel="Verify and continue"
              onVerify={(code) => verifyOtp(pendingPhone, code)}
              onResend={() => requestOtp(pendingPhone)}
              onBack={() => setPendingPhone(null)}
            />
          ) : (
            <form
              className="space-y-4"
              onSubmit={form.handleSubmit(async (values) => {
                setError(null);
                try {
                  const result = await signup({ ...values, email: values.email || undefined, accountType: "merchant" });
                  if (!result.signedIn) setPendingPhone(result.phone);
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Unable to register");
                }
              })}
            >
              {FIELDS.map((field) => (
                <div key={field.name} className="space-y-1.5">
                  <Label htmlFor={field.name}>{field.label}</Label>
                  <Input id={field.name} type={field.type} autoComplete={field.autoComplete} {...form.register(field.name)} />
                  {form.formState.errors[field.name]
                    ? <p className="text-xs text-destructive">{form.formState.errors[field.name]?.message}</p>
                    : field.hint ? <p className="text-xs text-muted-foreground">{field.hint}</p> : null}
                </div>
              ))}
              {error ? <p className="text-sm text-destructive">{error}</p> : null}
              <Button className="w-full" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? "Creating account..." : "Create merchant account"}
              </Button>
            </form>
          )}
        </Card>

        <p className="text-center text-sm text-muted-foreground">
          Already registered? <Link className="text-primary" href="/merchant/login">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
