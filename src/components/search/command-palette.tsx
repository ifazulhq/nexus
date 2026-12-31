"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Calendar,
  CheckSquare,
  Clock,
  FolderKanban,
  FolderOpen,
  LayoutDashboard,
  Plus,
  Search,
  Settings,
  Target,
  Wallet,
  Flame,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { SEARCH_TYPE_META, type SearchResultItem } from "@/domains/search/schemas";
import { cn } from "@/lib/utils";
import { HighlightedText } from "./highlighted-text";

interface PaletteItem {
  id: string;
  label: string;
  sublabel?: string;
  href: string;
  group: "results" | "recent" | "navigate" | "actions";
  badge?: string;
  icon: React.ReactNode;
}

interface StoredCommand {
  label: string;
  href: string;
  sublabel?: string;
}

const RECENT_STORAGE_KEY = "nexus.recentCommands";
const MAX_RECENT = 5;

const MODULE_ITEMS: PaletteItem[] = [
  {
    id: "nav-overview",
    label: "Overview",
    href: "/overview",
    group: "navigate",
    icon: <LayoutDashboard className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: "nav-intelligence",
    label: "Intelligence (AI Chat & Memory)",
    href: "/intelligence",
    group: "navigate",
    icon: <Bot className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: "nav-search",
    label: "Universal Search",
    href: "/search",
    group: "navigate",
    icon: <Search className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: "nav-schedule",
    label: "Schedule",
    href: "/schedule",
    group: "navigate",
    icon: <Calendar className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: "nav-tasks",
    label: "Tasks",
    href: "/tasks",
    group: "navigate",
    icon: <CheckSquare className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: "nav-goals",
    label: "Goals",
    href: "/goals",
    group: "navigate",
    icon: <Target className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: "nav-habits",
    label: "Habits",
    href: "/habits",
    group: "navigate",
    icon: <Flame className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: "nav-finance",
    label: "Finance",
    href: "/finance",
    group: "navigate",
    icon: <Wallet className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: "nav-knowledge",
    label: "Knowledge (Notes)",
    href: "/knowledge",
    group: "navigate",
    icon: <BookOpen className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: "nav-documents",
    label: "Documents & Receipts",
    href: "/documents",
    group: "navigate",
    icon: <FolderOpen className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: "nav-analytics",
    label: "Analytics",
    href: "/analytics",
    group: "navigate",
    icon: <BarChart3 className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: "nav-notifications",
    label: "Notifications",
    href: "/notifications",
    group: "navigate",
    icon: <Bell className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: "nav-workspaces",
    label: "Workspaces",
    href: "/workspaces",
    group: "navigate",
    icon: <FolderKanban className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: "nav-settings",
    label: "Settings & Security",
    href: "/settings",
    group: "navigate",
    icon: <Settings className="h-4 w-4" aria-hidden="true" />,
  },
];

const QUICK_ACTION_ITEMS: PaletteItem[] = [
  {
    id: "act-task",
    label: "Create task",
    sublabel: "Open Tasks workspace",
    href: "/tasks",
    group: "actions",
    icon: <Plus className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: "act-event",
    label: "Schedule event or reminder",
    sublabel: "Open Schedule",
    href: "/schedule",
    group: "actions",
    icon: <Plus className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: "act-txn",
    label: "Record transaction",
    sublabel: "Open Finance ledger",
    href: "/finance",
    group: "actions",
    icon: <Plus className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: "act-note",
    label: "Write a note",
    sublabel: "Open Knowledge base",
    href: "/knowledge",
    group: "actions",
    icon: <Plus className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: "act-doc",
    label: "Upload document or receipt",
    sublabel: "Open Documents",
    href: "/documents",
    group: "actions",
    icon: <Plus className="h-4 w-4" aria-hidden="true" />,
  },
];

export function CommandPalette({
  open,
  onOpenChange,
  workspaceId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<SearchResultItem[]>([]);
  const [isSearching, setIsSearching] = React.useState(false);
  const [recent, setRecent] = React.useState<StoredCommand[]>([]);
  const [activeIndex, setActiveIndex] = React.useState(0);

  // Global Ctrl+K / Cmd+K toggle
  React.useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onOpenChange]);

  // Load recent commands when opened
  React.useEffect(() => {
    if (!open) {
      setQuery("");
      setResults([]);
      setActiveIndex(0);
      return;
    }
    try {
      const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          setRecent(
            parsed
              .filter(
                (item): item is StoredCommand =>
                  typeof item === "object" &&
                  item !== null &&
                  typeof (item as StoredCommand).label === "string" &&
                  typeof (item as StoredCommand).href === "string" &&
                  (item as StoredCommand).href.startsWith("/"),
              )
              .slice(0, MAX_RECENT),
          );
        }
      }
    } catch {
      // ignore storage errors
    }
  }, [open]);

  // Debounced live search
  React.useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setIsSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      try {
        const params = new URLSearchParams({ q: trimmed, limit: "10" });
        if (workspaceId) params.set("workspaceId", workspaceId);
        const res = await fetch(`/api/search?${params.toString()}`, { signal: controller.signal });
        if (res.ok) {
          const json = await res.json();
          setResults((json.data?.results ?? []) as SearchResultItem[]);
        }
      } catch {
        // aborted or transient error
      } finally {
        setIsSearching(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, open, workspaceId]);

  const items: PaletteItem[] = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const out: PaletteItem[] = [];

    for (const r of results) {
      out.push({
        id: `res-${r.type}-${r.id}`,
        label: r.title,
        sublabel: r.snippet,
        href: r.href,
        group: "results",
        badge: SEARCH_TYPE_META[r.type].label,
        icon: <Search className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />,
      });
    }

    if (!q && recent.length > 0) {
      for (let i = 0; i < recent.length; i++) {
        const rec = recent[i]!;
        out.push({
          id: `rec-${i}-${rec.href}`,
          label: rec.label,
          sublabel: rec.sublabel,
          href: rec.href,
          group: "recent",
          icon: <Clock className="h-4 w-4 text-[var(--text-tertiary)]" aria-hidden="true" />,
        });
      }
    }

    const matchFilter = (item: PaletteItem) =>
      !q || item.label.toLowerCase().includes(q) || (item.sublabel ?? "").toLowerCase().includes(q);

    out.push(...MODULE_ITEMS.filter(matchFilter));
    out.push(...QUICK_ACTION_ITEMS.filter(matchFilter));

    if (q.length >= 2) {
      out.push({
        id: "open-full-search",
        label: `View all search results for "${query.trim()}"`,
        href: `/search?q=${encodeURIComponent(query.trim())}`,
        group: "navigate",
        icon: <Search className="h-4 w-4" aria-hidden="true" />,
      });
    }

    return out;
  }, [query, results, recent]);

  React.useEffect(() => {
    setActiveIndex(0);
  }, [items.length]);

  function activateItem(item: PaletteItem) {
    try {
      const next: StoredCommand[] = [
        { label: item.label, href: item.href, sublabel: item.sublabel },
        ...recent.filter((r) => !(r.href === item.href && r.label === item.label)),
      ].slice(0, MAX_RECENT);
      window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      setRecent(next);
    } catch {
      // ignore storage errors
    }
    onOpenChange(false);
    router.push(item.href);
  }

  function handleInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (items.length === 0 ? 0 : (prev + 1) % items.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (items.length === 0 ? 0 : (prev - 1 + items.length) % items.length));
    } else if (e.key === "Enter" && items[activeIndex]) {
      e.preventDefault();
      activateItem(items[activeIndex]!);
    }
  }

  const groupLabels: Record<PaletteItem["group"], string> = {
    results: "Matching records",
    recent: "Recent",
    navigate: "Go to module",
    actions: "Quick actions",
  };

  let lastGroup: PaletteItem["group"] | null = null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-w-xl gap-0 overflow-hidden p-0 top-[20%] translate-y-0"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search authorized workspace records, navigate modules, or launch quick actions.
        </DialogDescription>

        <div className="flex items-center gap-2.5 border-b border-[var(--border)] px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Search tasks, notes, finance, documents, or jump to a module..."
            aria-label="Command palette search"
            className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none"
          />
          <kbd className="hidden rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)] sm:inline">
            Esc
          </kbd>
        </div>

        <div
          className="max-h-[380px] overflow-y-auto p-2"
          role="listbox"
          aria-label="Command results"
        >
          {isSearching ? (
            <p className="px-3 py-2 text-xs text-[var(--text-secondary)]">Searching workspace…</p>
          ) : null}

          {!isSearching && items.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-[var(--text-secondary)]">
              No matching commands or records found.
            </p>
          ) : (
            items.map((item, idx) => {
              const showHeader = item.group !== lastGroup;
              lastGroup = item.group;
              const isActive = idx === activeIndex;
              return (
                <React.Fragment key={item.id}>
                  {showHeader ? (
                    <p className="px-2.5 pt-2.5 pb-1 text-[11px] font-medium text-[var(--text-tertiary)]">
                      {groupLabels[item.group]}
                    </p>
                  ) : null}
                  <button
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => activateItem(item)}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 rounded-[var(--radius-md)] px-2.5 py-2 text-left text-sm transition-colors",
                      isActive
                        ? "bg-[var(--accent-soft)] text-[var(--accent-hover)]"
                        : "text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="shrink-0">{item.icon}</span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          {item.group === "results" ? (
                            <HighlightedText text={item.label} query={query} />
                          ) : (
                            item.label
                          )}
                        </span>
                        {item.sublabel ? (
                          <span className="block truncate text-xs text-[var(--text-secondary)]">
                            {item.group === "results" ? (
                              <HighlightedText text={item.sublabel} query={query} />
                            ) : (
                              item.sublabel
                            )}
                          </span>
                        ) : null}
                      </span>
                    </span>
                    {item.badge ? (
                      <Badge variant="neutral" className="shrink-0 text-[10px]">
                        {item.badge}
                      </Badge>
                    ) : null}
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2 text-[11px] text-[var(--text-secondary)]">
          <span>↑↓ navigate · Enter open · Esc close</span>
          <span>Ask AI available in /intelligence</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
