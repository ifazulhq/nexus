import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth/guard";
import { ensureUserBootstrapped, getMe } from "@/domains/identity/service";
import { getFeatureAvailability } from "@/lib/env";
import { DATE_FORMATS } from "@/domains/identity/schemas";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  let session;
  try {
    session = await requireSession();
  } catch {
    redirect("/sign-in?next=/onboarding");
  }

  await ensureUserBootstrapped({
    userId: session.userId,
    name: session.name,
    email: session.email,
  });

  const user = await getMe(session.userId);
  const { aiConfigured } = getFeatureAvailability();
  const profile = user.profile;

  const rawDateFmt = profile?.dateFormat ?? "yyyy-MM-dd";
  const initialDateFormat = (DATE_FORMATS as readonly string[]).includes(rawDateFmt)
    ? (rawDateFmt as (typeof DATE_FORMATS)[number])
    : "yyyy-MM-dd";

  const selectedModules = Array.isArray(profile?.selectedModules)
    ? profile.selectedModules.filter((x): x is string => typeof x === "string")
    : [];
  const initialWidgets = Array.isArray(profile?.initialWidgets)
    ? profile.initialWidgets.filter((x): x is string => typeof x === "string")
    : [];

  return (
    <main id="main-content" className="min-h-screen bg-[var(--surface-subtle)]">
      <OnboardingWizard
        initialEmail={user.email}
        initialDisplayName={profile?.displayName ?? user.name}
        initialLocale={profile?.locale ?? "en-US"}
        initialTimezone={profile?.timezone ?? "UTC"}
        initialDateFormat={initialDateFormat}
        initialTimeFormat={profile?.timeFormat ?? "HOUR_24"}
        initialWeekStart={profile?.weekStart ?? "MONDAY"}
        initialSelectedModules={selectedModules}
        initialWidgets={initialWidgets}
        aiConfigured={aiConfigured.gemini || aiConfigured.openai}
      />
    </main>
  );
}
