import { getFeatureAvailability } from "@/lib/env";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const dynamic = "force-dynamic";

export default function ForgotPasswordPage() {
  const { emailConfigured } = getFeatureAvailability();
  return <ForgotPasswordForm emailConfigured={emailConfigured} />;
}
