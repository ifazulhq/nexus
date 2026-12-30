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

export function ResetPasswordForm({ token }: { token: string | null }) {
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [done, setDone] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!token) {
      setError("Reset token is missing or invalid.");
      return;
    }
    if (password.length < 10) {
      setError("Password must be at least 10 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await authClient.resetPassword({
        newPassword: password,
        token,
      });

      if (result.error) {
        setError(result.error.message ?? "Reset link is invalid or expired.");
        setIsSubmitting(false);
        return;
      }

      setDone(true);
    } catch {
      setError("Unable to reset password. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Card className="shadow-[var(--shadow-sm)]">
      <CardHeader>
        <CardTitle className="text-xl">Choose a new password</CardTitle>
        <CardDescription>Use at least 10 characters to keep your account secure.</CardDescription>
      </CardHeader>
      <CardContent>
        {!token ? (
          <div
            role="alert"
            className="rounded-[var(--radius-md)] border border-[#f6c4c4] bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger-hover)]"
          >
            This reset link is missing a token. Request a new password reset link.
          </div>
        ) : done ? (
          <div
            role="status"
            className="rounded-[var(--radius-md)] border border-[#b8efe2] bg-[var(--success-soft)] px-3 py-3 text-sm text-[var(--success-text)]"
          >
            Your password has been updated. You can now sign in with your new password.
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
              <Label htmlFor="reset-password">New password</Label>
              <Input
                id="reset-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={10}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="reset-confirm">Confirm new password</Label>
              <Input
                id="reset-confirm"
                type="password"
                autoComplete="new-password"
                required
                minLength={10}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>

            <Button type="submit" className="w-full" isLoading={isSubmitting}>
              Update password
            </Button>
          </form>
        )}
      </CardContent>
      <CardFooter className="justify-center">
        <Link
          href="/sign-in"
          className="text-sm font-medium text-[var(--accent-solid)] hover:underline"
        >
          Return to sign in
        </Link>
      </CardFooter>
    </Card>
  );
}
