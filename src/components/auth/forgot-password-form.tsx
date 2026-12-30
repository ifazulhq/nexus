"use client";

import * as React from "react";
import Link from "next/link";
import { authClient } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function ForgotPasswordForm({ emailConfigured }: { emailConfigured: boolean }) {
  const [email, setEmail] = React.useState("");
  const [submitted, setSubmitted] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const result = await authClient.requestPasswordReset({
        email: email.trim().toLowerCase(),
        redirectTo: "/reset-password",
      });

      if (result.error) {
        setError(result.error.message ?? "Unable to process reset request right now.");
        setIsSubmitting(false);
        return;
      }

      setSubmitted(true);
    } catch {
      setError("Unable to reach the authentication service. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Card className="shadow-[var(--shadow-sm)]">
      <CardHeader>
        <CardTitle className="text-xl">Reset your password</CardTitle>
        <CardDescription>
          Enter your account email to request a password reset link.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!emailConfigured ? (
          <div className="mb-4 rounded-[var(--radius-md)] border border-[#f6dca8] bg-[var(--warning-soft)] px-3 py-2 text-xs text-[var(--warning-text)]">
            Email delivery is not configured in this environment. In local development, reset links
            are written to the server log rather than emailed.
          </div>
        ) : null}

        {submitted ? (
          <div
            role="status"
            className="rounded-[var(--radius-md)] border border-[#b8efe2] bg-[var(--success-soft)] px-3 py-3 text-sm text-[var(--success-text)]"
          >
            {emailConfigured
              ? "If an account exists for that email, a reset link has been queued for delivery."
              : "Request recorded. If an account exists for that email, check the development server log for the reset link."}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
            {error ? (
              <div
                role="alert"
                className="rounded-[var(--radius-md)] border border-[#f6c4c4] bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger-hover)]"
              >
                {error}
              </div>
            ) : null}

            <div className="grid gap-1.5">
              <Label htmlFor="forgot-email">Email</Label>
              <Input
                id="forgot-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <Button type="submit" className="w-full" isLoading={isSubmitting}>
              Request reset link
            </Button>
          </form>
        )}
      </CardContent>
      <CardFooter className="justify-center">
        <Link
          href="/sign-in"
          className="text-sm font-medium text-[var(--accent-solid)] hover:underline"
        >
          Back to sign in
        </Link>
      </CardFooter>
    </Card>
  );
}
