import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/state-views";

export default function NotFound() {
  return (
    <main id="main-content" className="mx-auto flex min-h-screen max-w-2xl items-center px-6 py-16">
      <EmptyState
        title="Page not found"
        description="The page you requested does not exist or has not been built in the current phase yet."
        actionNode={
          <Button asChild variant="primary" size="sm">
            <Link href="/">Return to overview</Link>
          </Button>
        }
        className="w-full"
      />
    </main>
  );
}
