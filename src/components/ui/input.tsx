import * as React from "react";
import { cn } from "@/lib/utils";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = "text", hasError = false, ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        aria-invalid={hasError || undefined}
        className={cn(
          "flex h-9 w-full rounded-[var(--radius-md)] border bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--text-primary)] transition-colors duration-[var(--motion-fast)] placeholder:text-[var(--text-tertiary)] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--focus-ring)] disabled:cursor-not-allowed disabled:bg-[var(--surface-subtle)] disabled:opacity-60",
          hasError
            ? "border-[var(--danger)] focus-visible:outline-[var(--danger)]"
            : "border-[var(--border-strong)] hover:border-[var(--text-tertiary)]",
          className,
        )}
        {...props}
      />
    );
  },
);

Input.displayName = "Input";
