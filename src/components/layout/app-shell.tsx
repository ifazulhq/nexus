"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Calendar,
  CheckSquare,
  ChevronDown,
  Compass,
  CreditCard,
  FilePlus2,
  FolderKanban,
  FolderOpen,
  GraduationCap,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Rocket,
  Search,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Wallet,
  Zap,
} from "lucide-react";
import { authClient } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CommandPalette } from "@/components/search/command-palette";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  href?: string;
  matchPrefixes?: string[];
  phase?: string;
  badgeCount?: number;
  icon: React.ComponentType<{ className?: string }>;
}

const PRIMARY_NAV: NavItem[] = [
  { label: "Overview", href: "/overview", icon: LayoutDashboard },
  { label: "Intelligence", href: "/intelligence", icon: Bot },
  { label: "Schedule", href: "/schedule", icon: Calendar },
  {
    label: "Goals & Tasks",
    href: "/tasks",
    matchPrefixes: ["/tasks", "/goals", "/habits"],
    icon: CheckSquare,
  },
  { label: "Finance", href: "/finance", icon: Wallet },
  { label: "Shopping", href: "/shopping", icon: ShoppingBag },
  { label: "Daily Life", href: "/life", icon: Compass },
  { label: "Learning", href: "/learning", icon: GraduationCap },
  { label: "Wellness", href: "/wellness", icon: HeartPulse },
  { label: "Communication", href: "/communication", icon: Mail },
  { label: "Voice", href: "/voice", icon: Mic },
  { label: "Knowledge", href: "/knowledge", icon: BookOpen },
  { label: "Documents", href: "/documents", icon: FolderOpen },
  { label: "Create Studio", href: "/create", icon: FilePlus2 },
  { label: "Actions", href: "/actions", icon: Zap },
  { label: "Autopilot", href: "/autopilot", icon: Rocket },
];

const SECONDARY_NAV_BASE: NavItem[] = [
  { label: "Workspaces", href: "/workspaces", icon: FolderKanban },
  { label: "Search", href: "/search", icon: Search },
  { label: "Notifications", href: "/notifications", icon: Bell },
  { label: "Integrations", href: "/integrations", icon: Plug },
  { label: "Analytics", href: "/analytics", icon: BarChart3 },
  { label: "Protect", href: "/protect", icon: ShieldAlert },
  { label: "Billing", href: "/billing", icon: CreditCard },
  { label: "Ops Admin", href: "/admin", icon: Activity },
  { label: "Settings", href: "/settings", icon: Settings },
];

export interface AppShellWorkspace {
  id: string;
  name: string;
  type: "PERSONAL" | "SHARED";
  role: "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";
}

interface AppShellProps {
  user: {
    name: string;
    email: string;
  };
  workspaces: AppShellWorkspace[];
  unreadNotifications?: number;
  children: React.ReactNode;
}

function SidebarNavList({
  items,
  pathname,
  collapsed,
  onNavigate,
}: {
  items: NavItem[];
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  return (
    <ul className="grid gap-1">
      {items.map((item) => {
        const Icon = item.icon;
        const prefixes = item.matchPrefixes ?? (item.href ? [item.href] : []);
        const active = prefixes.some(
          (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
        );

        if (!item.href) {
          return (
            <li key={item.label}>
              <div
                aria-disabled="true"
                title={collapsed ? `${item.label} (planned ${item.phase})` : undefined}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-[var(--radius-md)] px-2.5 py-2 text-sm text-[var(--text-tertiary)] select-none",
                  collapsed && "justify-center px-0",
                )}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {!collapsed ? <span>{item.label}</span> : null}
                </span>
                {!collapsed && item.phase ? (
                  <span className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--text-secondary)]">
                    {item.phase}
                  </span>
                ) : null}
              </div>
            </li>
          );
        }

        return (
          <li key={item.label}>
            <Link
              href={item.href}
              onClick={onNavigate}
              title={collapsed ? item.label : undefined}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center justify-between gap-2.5 rounded-[var(--radius-md)] px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]",
                active
                  ? "bg-[var(--accent-soft)] text-[var(--accent-hover)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]",
                collapsed && "justify-center px-0",
              )}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {!collapsed ? <span>{item.label}</span> : null}
              </span>
              {!collapsed && item.badgeCount && item.badgeCount > 0 ? (
                <Badge variant="accent" className="px-1.5 py-0 text-[10px] tabular-nums">
                  {item.badgeCount}
                </Badge>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function AppShell({ user, workspaces, unreadNotifications = 0, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [activeWorkspaceId, setActiveWorkspaceId] = React.useState(workspaces[0]?.id ?? "");

  const secondaryNav = React.useMemo(
    () =>
      SECONDARY_NAV_BASE.map((item) =>
        item.href === "/notifications" ? { ...item, badgeCount: unreadNotifications } : item,
      ),
    [unreadNotifications],
  );

  const activeWorkspace =
    workspaces.find((ws) => ws.id === activeWorkspaceId) ?? workspaces[0] ?? null;

  async function handleSignOut() {
    await authClient.signOut();
    router.push("/sign-in");
    router.refresh();
  }

  return (
    <div className="flex min-h-screen bg-[var(--background)]">
      {/* Desktop Sidebar */}
      <aside
        aria-label="Primary navigation"
        className={cn(
          "hidden shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface)] transition-[width] duration-200 md:flex",
          collapsed ? "w-[68px]" : "w-[252px]",
        )}
      >
        <div className="flex h-[var(--header-height)] items-center justify-between border-b border-[var(--border)] px-3.5">
          <Link
            href="/overview"
            className={cn(
              "inline-flex items-center gap-2.5 rounded-[var(--radius-md)] text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]",
              collapsed && "mx-auto",
            )}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--accent-solid)]">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            {!collapsed ? (
              <span className="text-base font-semibold tracking-tight">NEXUS</span>
            ) : null}
          </Link>
          {!collapsed ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Collapse sidebar"
              onClick={() => setCollapsed(true)}
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            </Button>
          ) : null}
        </div>

        <nav className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-4">
          {collapsed ? (
            <div className="flex justify-center">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Expand sidebar"
                onClick={() => setCollapsed(false)}
              >
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          ) : null}

          <div>
            {!collapsed ? (
              <p className="mb-2 px-2.5 text-xs font-medium text-[var(--text-tertiary)]">
                Workspace
              </p>
            ) : null}
            <SidebarNavList items={PRIMARY_NAV} pathname={pathname} collapsed={collapsed} />
          </div>

          <div className="mt-auto">
            {!collapsed ? (
              <p className="mb-2 px-2.5 text-xs font-medium text-[var(--text-tertiary)]">System</p>
            ) : null}
            <SidebarNavList items={secondaryNav} pathname={pathname} collapsed={collapsed} />
          </div>
        </nav>
      </aside>

      {/* Mobile Drawer */}
      <Drawer open={mobileOpen} onOpenChange={setMobileOpen}>
        <DrawerContent side="left" className="w-72 p-0">
          <div className="flex h-[var(--header-height)] items-center gap-2.5 border-b border-[var(--border)] px-4">
            <span className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--accent-solid)]">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <DrawerTitle className="text-base font-semibold text-[var(--text-primary)]">
              NEXUS
            </DrawerTitle>
          </div>
          <nav
            aria-label="Mobile navigation"
            className="flex flex-1 flex-col gap-6 overflow-y-auto p-3"
          >
            <SidebarNavList
              items={PRIMARY_NAV}
              pathname={pathname}
              collapsed={false}
              onNavigate={() => setMobileOpen(false)}
            />
            <div className="border-t border-[var(--border)] pt-4">
              <SidebarNavList
                items={secondaryNav}
                pathname={pathname}
                collapsed={false}
                onNavigate={() => setMobileOpen(false)}
              />
            </div>
          </nav>
        </DrawerContent>
      </Drawer>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[var(--header-height)] items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="md:hidden"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </Button>

            {activeWorkspace ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="secondary" size="sm" className="max-w-[220px]">
                    <span className="truncate">{activeWorkspace.name}</span>
                    <Badge variant="neutral" className="hidden sm:inline-flex">
                      {activeWorkspace.type === "PERSONAL" ? "Personal" : "Shared"}
                    </Badge>
                    <ChevronDown
                      className="h-3.5 w-3.5 text-[var(--text-secondary)]"
                      aria-hidden="true"
                    />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-60">
                  {workspaces.map((ws) => (
                    <DropdownMenuItem
                      key={ws.id}
                      onSelect={() => setActiveWorkspaceId(ws.id)}
                      className="justify-between"
                    >
                      <span className="truncate">{ws.name}</span>
                      <span className="text-xs text-[var(--text-tertiary)]">
                        {ws.type === "PERSONAL" ? "Personal" : ws.role}
                      </span>
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => router.push("/workspaces")}>
                    Manage workspaces
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-label="Open command palette"
              onClick={() => setPaletteOpen(true)}
              className="gap-2"
            >
              <Search className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
              <span className="hidden text-xs text-[var(--text-secondary)] sm:inline">Search</span>
              <kbd className="hidden rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-1 font-mono text-[10px] text-[var(--text-tertiary)] md:inline">
                Ctrl K
              </kbd>
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="sm" className="max-w-[200px]">
                  <span className="truncate font-medium text-[var(--text-primary)]">
                    {user.name}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <div className="px-2.5 py-2">
                  <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                    {user.name}
                  </p>
                  <p className="truncate text-xs text-[var(--text-secondary)]">{user.email}</p>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => router.push("/settings")}>
                  Settings & security
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => router.push("/onboarding")}>
                  Setup preferences
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem destructive onSelect={handleSignOut}>
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main id="main-content" className="flex-1 bg-[var(--surface-subtle)] p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        workspaceId={activeWorkspace?.id}
      />
    </div>
  );
}
