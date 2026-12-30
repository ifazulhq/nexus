import { getFeatureAvailability } from "@/lib/env";
import { sanitizeNextPath } from "@/lib/security/redirect";
import { SignInForm } from "@/components/auth/sign-in-form";

export const dynamic = "force-dynamic";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const { oauthProviders } = getFeatureAvailability();
  return <SignInForm nextPath={sanitizeNextPath(params.next)} oauthProviders={oauthProviders} />;
}
