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

const schema = z.object({
  name: z.string().trim().min(2, "Enter your full name"),
  phone: z.string().trim().regex(/^(\+?91)?[\s-]?[6-9]\d{4}[\s-]?\d{5}$/, "Enter a valid 10-digit mobile number"),
  email: z.string().trim().email("Enter a valid email").optional().or(z.literal("")),
  password: z
    .string()
    .min(8, "At least 8 characters")
    .regex(/[A-Za-z]/, "Include a letter")
    .regex(/\d/, "Include a number"),
});

type FormData = z.infer<typeof schema>;

const FIELDS: { name: keyof FormData; label: string; type: string; autoComplete: string; hint?: string }[] = [
  { name: "name", label: "Full name", type: "text", autoComplete: "name" },
  { name: "phone", label: "Mobile number", type: "tel", autoComplete: "tel", hint: "We'll send a code to confirm it." },
  { name: "email", label: "Email (optional)", type: "email", autoComplete: "email" },
  { name: "password", label: "Password", type: "password", autoComplete: "new-password", hint: "At least 8 characters, with a letter and a number." },
];

export default function CustomerRegisterPage() {
  const { register: signup, requestOtp, verifyOtp } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [pendingPhone, setPendingPhone] = useState<string | null>(null);
  const form = useForm<FormData>({ resolver: zodResolver(schema), defaultValues: { name: "", phone: "", email: "", password: "" } });

  return (
    <div className="page-wrap max-w-lg py-12">
      <Logo />
      <h1 className="mt-8 font-display text-3xl font-semibold">{pendingPhone ? "Confirm your number" : "Create your account"}</h1>

      {pendingPhone ? (
        <div className="mt-6">
          <OtpForm
            phone={pendingPhone}
            submitLabel="Verify and continue"
            onVerify={(code) => verifyOtp(pendingPhone, code)}
            onResend={() => requestOtp(pendingPhone)}
            onBack={() => setPendingPhone(null)}
          />
        </div>
      ) : (
        <form
          className="mt-6 space-y-4"
          onSubmit={form.handleSubmit(async (values) => {
            setError(null);
            try {
              const result = await signup({ ...values, email: values.email || undefined });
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
            {form.formState.isSubmitting ? "Creating account..." : "Create account"}
          </Button>
        </form>
      )}

      <p className="mt-4 text-sm text-muted-foreground">
        Already have an account? <Link className="text-primary" href="/login">Sign in</Link>
      </p>
    </div>
  );
}
