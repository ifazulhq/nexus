"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { sanitizeNextPath } from "@/lib/security/redirect";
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

interface SignInFormProps {
  nextPath: string;
  oauthProviders: {
    google: boolean;
    microsoft: boolean;
  };
}

export function SignInForm({ nextPath, oauthProviders }: SignInFormProps) {
  const router = useRouter();
  const safeNext = sanitizeNextPath(nextPath, "/overview");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const result = await authClient.signIn.email({
        email: email.trim().toLowerCase(),
        password,
        callbackURL: safeNext,
      });

      if (result.error) {
        setError(result.error.message ?? "Invalid email or password. Please try again.");
        setIsSubmitting(false);
        return;
      }

      router.push(safeNext);
      router.refresh();
    } catch {
      setError("Unable to reach the authentication service. Please try again.");
      setIsSubmitting(false);
    }
  }

  async function handleSocialSignIn(provider: "google" | "microsoft") {
    setError(null);
    setIsSubmitting(true);
    try {
      await authClient.signIn.social({
        provider,
        callbackURL: safeNext,
      });
    } catch {
      setError(`Unable to start ${provider} sign-in.`);
      setIsSubmitting(false);
    }
  }

  const hasSocial = oauthProviders.google || oauthProviders.microsoft;

  return (
    <Card className="shadow-[var(--shadow-sm)]">
      <CardHeader>
        <CardTitle className="text-xl">Sign in to NEXUS</CardTitle>
        <CardDescription>Access your private personal intelligence workspace.</CardDescription>
      </CardHeader>
      <CardContent>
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
            <Label htmlFor="signin-email">Email</Label>
            <Input
              id="signin-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="signin-password">Password</Label>
              <Link
                href="/forgot-password"
                className="text-xs font-medium text-[var(--accent-solid)] hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <Input
              id="signin-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <Button type="submit" className="w-full" isLoading={isSubmitting}>
            Sign in
          </Button>
        </form>

        {hasSocial ? (
          <div className="mt-5 grid gap-2 border-t border-[var(--border)] pt-5">
            <p className="text-center text-xs text-[var(--text-secondary)]">Or continue with</p>
            {oauthProviders.google ? (
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                disabled={isSubmitting}
                onClick={() => handleSocialSignIn("google")}
              >
                Continue with Google
              </Button>
            ) : null}
            {oauthProviders.microsoft ? (
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                disabled={isSubmitting}
                onClick={() => handleSocialSignIn("microsoft")}
              >
                Continue with Microsoft
              </Button>
            ) : null}
          </div>
        ) : (
          <p className="mt-5 border-t border-[var(--border)] pt-4 text-center text-xs text-[var(--text-tertiary)]">
            Social sign-in providers (Google, Microsoft) are not configured in this environment.
          </p>
        )}
      </CardContent>
      <CardFooter className="justify-center">
        <p className="text-sm text-[var(--text-secondary)]">
          New to NEXUS?{" "}
          <Link href="/register" className="font-medium text-[var(--accent-solid)] hover:underline">
            Create an account
          </Link>
        </p>
      </CardFooter>
    </Card>
  );
}
