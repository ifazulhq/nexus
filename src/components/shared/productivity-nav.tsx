"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CheckSquare, Flame, Target } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/tasks", label: "Tasks", icon: CheckSquare },
  { href: "/goals", label: "Goals & Milestones", icon: Target },
  { href: "/habits", label: "Habits", icon: Flame },
];

export function ProductivityNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Goals and tasks sections"
      className="inline-flex flex-wrap items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-1 shadow-[var(--shadow-xs)]"
    >
      {ITEMS.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-2 rounded-[var(--radius-sm)] px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]",
              active
                ? "bg-[var(--accent-soft)] text-[var(--accent-hover)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]",
            )}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
