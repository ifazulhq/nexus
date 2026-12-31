import { ShieldAlert } from "lucide-react";
import { requirePageSession } from "@/lib/auth/guard";
import { getOpsAdminSnapshot, isOpsAdminEmail } from "@/domains/admin/service";
import { AdminClient } from "@/components/admin/admin-client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const session = await requirePageSession("/admin");

  if (!isOpsAdminEmail(session.email)) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Ops Admin
        </h1>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldAlert className="h-4 w-4 text-amber-600" aria-hidden="true" />
              Access restricted (403)
            </CardTitle>
            <CardDescription>
              Operational administration is fail-closed by default and restricted to accounts listed
              in{" "}
              <code className="rounded bg-[var(--surface-muted)] px-1 font-mono text-xs">
                OPS_ADMIN_EMAILS
              </code>
              .
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-[var(--text-secondary)]">
            No operational telemetry or feature flags were loaded. Private user data is never
            browsable from this surface.
          </CardContent>
        </Card>
      </div>
    );
  }

  const snapshot = await getOpsAdminSnapshot();
  return <AdminClient initialData={snapshot} />;
}
