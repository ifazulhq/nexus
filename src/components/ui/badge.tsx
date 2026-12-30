import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
  {
    variants: {
      variant: {
        neutral: "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]",
        accent: "border-[#c7d2fe] bg-[var(--accent-soft)] text-[var(--accent-hover)]",
        ai: "border-[#ddd6fe] bg-[var(--ai-violet-soft)] text-[var(--ai-violet-text)]",
        success: "border-[#b8efe2] bg-[var(--success-soft)] text-[var(--success-text)]",
        warning: "border-[#f6dca8] bg-[var(--warning-soft)] text-[var(--warning-text)]",
        danger: "border-[#f6c4c4] bg-[var(--danger-soft)] text-[var(--danger-hover)]",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { badgeVariants };
