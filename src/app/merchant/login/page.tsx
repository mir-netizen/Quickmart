"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { useFeatures } from "@/lib/features";

const schema = z.object({
  identifier: z.string().trim().min(3, "Enter your phone number or email"),
  password: z.string().min(1, "Enter your password"),
});

type LoginFormData = z.infer<typeof schema>;

export default function MerchantLoginPage() {
  const features = useFeatures();
  const { login } = useAuth();
  const [error, setError] = useState<string | null>(null);

  const form = useForm<LoginFormData>({
    resolver: zodResolver(schema),
    defaultValues: { identifier: "", password: "" },
  });

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-md">
            <Store className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-3xl font-bold tracking-tight">Merchant Portal</h1>
          <p className="mt-1 text-sm text-muted-foreground">Manage your local shop, catalog, orders, and daily earnings.</p>
        </div>

        <Card className="p-6 shadow-card">
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit(async (values) => {
              setError(null);
              try {
                await login(values.identifier, values.password);
              } catch (err) {
                setError(err instanceof Error ? err.message : "Unable to sign in");
              }
            })}
          >
            <div className="space-y-1.5">
              <Label htmlFor="identifier">Phone number or email</Label>
              <Input id="identifier" autoComplete="username" {...form.register("identifier")} />
              {form.formState.errors.identifier && (
                <p className="text-xs text-destructive">{form.formState.errors.identifier.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" autoComplete="current-password" {...form.register("password")} />
              {form.formState.errors.password && (
                <p className="text-xs text-destructive">{form.formState.errors.password.message}</p>
              )}
            </div>

            {features.otp ? <p className="text-right text-sm"><Link className="text-primary" href="/forgot-password">Forgot password?</Link></p> : null}

            {error && <p className="text-sm text-destructive">{error}</p>}

            <Button className="w-full" type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? "Signing in..." : "Sign In to Store"}
            </Button>
          </form>

        </Card>

        <p className="text-center text-sm text-muted-foreground">
          New shop owner? <Link className="text-primary" href="/merchant/register">Register your shop</Link>
        </p>

        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <Link href="/" className="hover:text-foreground">
            ← Customer App
          </Link>
          <Link href="/admin/login" className="hover:text-foreground">
            Admin Portal →
          </Link>
        </div>
      </div>
    </div>
  );
}
