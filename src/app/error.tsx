"use client";

import { ErrorState } from "@/components/shared/state-views";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main id="main-content" className="mx-auto flex min-h-screen max-w-2xl items-center px-6 py-16">
      <ErrorState
        title="Unable to load NEXUS"
        description="An unexpected error interrupted rendering. You can safely retry without losing saved records."
        actionLabel="Retry"
        onAction={reset}
        className="w-full"
      />
    </main>
  );
}
