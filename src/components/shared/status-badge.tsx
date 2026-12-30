import * as React from "react";
import { AlertCircle, CheckCircle2, Clock, MinusCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export type StatusTone = "healthy" | "warning" | "error" | "neutral";

const TONE_META: Record<
  StatusTone,
  { variant: "success" | "warning" | "danger" | "neutral"; icon: React.ReactNode }
> = {
  healthy: {
    variant: "success",
    icon: <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />,
  },
  warning: {
    variant: "warning",
    icon: <Clock className="h-3.5 w-3.5" aria-hidden="true" />,
  },
  error: {
    variant: "danger",
    icon: <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />,
  },
  neutral: {
    variant: "neutral",
    icon: <MinusCircle className="h-3.5 w-3.5" aria-hidden="true" />,
  },
};

/**
 * Accessible status indicator that pairs colour with both an icon and explicit text label.
 */
export function StatusBadge({ tone, label }: { tone: StatusTone; label: string }) {
  const meta = TONE_META[tone];
  return (
    <Badge variant={meta.variant}>
      {meta.icon}
      <span>{label}</span>
    </Badge>
  );
}
