import { requirePageSession } from "@/lib/auth/guard";
import { getBillingSnapshot } from "@/domains/billing/service";
import { BillingClient } from "@/components/billing/billing-client";

export const dynamic = "force-dynamic";

export default async function BillingPage() {
  const session = await requirePageSession("/billing");
  const snapshot = await getBillingSnapshot(session.userId);

  return <BillingClient initialData={snapshot} />;
}
