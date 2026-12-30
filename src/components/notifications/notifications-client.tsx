"use client";

import * as React from "react";
import Link from "next/link";
import { Bell, CheckCheck, ExternalLink, X } from "lucide-react";
import { EmptyState } from "@/components/shared/state-views";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ALL_NOTIFICATION_CATEGORIES } from "@/domains/notifications/schemas";

export interface NotificationItem {
  id: string;
  category: string;
  title: string;
  body: string | null;
  deepLink: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPrefItem {
  category: string;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  pushEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
}

export function NotificationsClient({
  initialItems,
  initialUnreadCount,
  initialPreferences,
}: {
  initialItems: NotificationItem[];
  initialUnreadCount: number;
  initialPreferences: NotificationPrefItem[];
}) {
  const [items, setItems] = React.useState(initialItems);
  const [unreadCount, setUnreadCount] = React.useState(initialUnreadCount);
  const [preferences, setPreferences] = React.useState(initialPreferences);
  const [categoryFilter, setCategoryFilter] = React.useState("ALL");
  const [unreadOnly, setUnreadOnly] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function reload(cat = categoryFilter, onlyUnread = unreadOnly) {
    const params = new URLSearchParams();
    if (cat !== "ALL") params.set("category", cat);
    if (onlyUnread) params.set("unreadOnly", "true");
    const response = await fetch(`/api/notifications?${params.toString()}`);
    const json = await response.json();
    if (!response.ok) {
      setError(json?.error?.message ?? "Unable to load notifications.");
      return;
    }
    setItems(json.data.items as NotificationItem[]);
    setUnreadCount(json.data.unreadCount as number);
  }

  async function handleAction(id: string, action: "mark_read" | "mark_unread" | "dismiss") {
    const response = await fetch(`/api/notifications/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (!response.ok) {
      setError("Unable to update notification.");
      return;
    }
    await reload();
  }

  async function handleMarkAllRead() {
    const response = await fetch("/api/notifications/mark-all-read", { method: "POST" });
    if (!response.ok) {
      setError("Unable to mark all as read.");
      return;
    }
    setFeedback("All notifications marked read.");
    await reload();
  }

  async function handleSavePref(pref: NotificationPrefItem) {
    setError(null);
    const response = await fetch("/api/notifications/preferences", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(pref),
    });
    if (!response.ok) {
      setError("Unable to save notification preference.");
      return;
    }
    setPreferences((prev) => prev.map((p) => (p.category === pref.category ? pref : p)));
    setFeedback(`Saved preferences for ${pref.category.replace("_", " ")}.`);
  }

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Notifications
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {unreadCount} unread in-app {unreadCount === 1 ? "notification" : "notifications"}.
            Email and Web Push adapters land in Phase C3.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={unreadCount === 0}
          onClick={handleMarkAllRead}
        >
          <CheckCheck className="h-4 w-4" aria-hidden="true" />
          Mark all read
        </Button>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-[#f6c4c4] bg-[var(--danger-soft)] px-4 py-2.5 text-sm text-[var(--danger-hover)]"
        >
          {error}
        </div>
      ) : null}
      {feedback ? (
        <div
          role="status"
          className="rounded-[var(--radius-md)] border border-[#b8efe2] bg-[var(--success-soft)] px-4 py-2 text-sm text-[var(--success-text)]"
        >
          {feedback}
        </div>
      ) : null}

      <Tabs defaultValue="inbox">
        <TabsList>
          <TabsTrigger value="inbox">Inbox ({unreadCount})</TabsTrigger>
          <TabsTrigger value="preferences">Preferences & Quiet hours</TabsTrigger>
        </TabsList>

        <TabsContent value="inbox" className="grid gap-4">
          <Card className="p-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={categoryFilter === "ALL" ? "primary" : "secondary"}
                  onClick={() => {
                    setCategoryFilter("ALL");
                    void reload("ALL", unreadOnly);
                  }}
                >
                  All
                </Button>
                {ALL_NOTIFICATION_CATEGORIES.slice(0, 5).map((cat) => (
                  <Button
                    key={cat}
                    type="button"
                    size="sm"
                    variant={categoryFilter === cat ? "primary" : "secondary"}
                    onClick={() => {
                      setCategoryFilter(cat);
                      void reload(cat, unreadOnly);
                    }}
                  >
                    {cat.charAt(0) + cat.slice(1).toLowerCase()}
                  </Button>
                ))}
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
                <span>Unread only</span>
                <Switch
                  checked={unreadOnly}
                  onCheckedChange={(checked) => {
                    setUnreadOnly(checked);
                    void reload(categoryFilter, checked);
                  }}
                />
              </label>
            </div>
          </Card>

          {items.length === 0 ? (
            <EmptyState
              icon={<Bell className="h-5 w-5" aria-hidden="true" />}
              title="All caught up"
              description="No notifications match the selected filters."
            />
          ) : (
            <div className="grid gap-2.5">
              {items.map((item) => (
                <Card
                  key={item.id}
                  className={item.readAt ? "" : "border-[#c7d2fe] bg-[var(--accent-soft)]/30"}
                >
                  <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-sm">{item.title}</CardTitle>
                        <Badge variant={item.readAt ? "neutral" : "accent"}>
                          {item.readAt ? "Read" : "Unread"}
                        </Badge>
                        <Badge variant="neutral">{item.category}</Badge>
                      </div>
                      {item.body ? (
                        <CardDescription className="mt-1 text-xs">{item.body}</CardDescription>
                      ) : null}
                      <p className="mt-1 font-mono text-[11px] text-[var(--text-tertiary)] tabular-nums">
                        {item.createdAt.slice(0, 16).replace("T", " ")} UTC
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      {item.deepLink ? (
                        <Button asChild variant="secondary" size="sm">
                          <Link href={item.deepLink}>
                            Open
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          handleAction(item.id, item.readAt ? "mark_unread" : "mark_read")
                        }
                      >
                        {item.readAt ? "Mark unread" : "Mark read"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Dismiss ${item.title}`}
                        onClick={() => handleAction(item.id, "dismiss")}
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </CardHeader>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="preferences" className="grid gap-3">
          {preferences.map((pref) => (
            <Card key={pref.category}>
              <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    {pref.category.replace("_", " ")}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Email & push delivery: provider not configured (Phase C3).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-xs">
                    <span>In-app</span>
                    <Switch
                      checked={pref.inAppEnabled}
                      onCheckedChange={(checked) =>
                        handleSavePref({ ...pref, inAppEnabled: checked })
                      }
                    />
                  </label>
                  <label className="flex items-center gap-2 text-xs">
                    <span>Quiet hours</span>
                    <Switch
                      checked={pref.quietHoursEnabled}
                      onCheckedChange={(checked) =>
                        handleSavePref({ ...pref, quietHoursEnabled: checked })
                      }
                    />
                  </label>
                  {pref.quietHoursEnabled ? (
                    <div className="flex items-center gap-1.5">
                      <Input
                        type="time"
                        aria-label={`${pref.category} quiet hours start`}
                        className="h-8 w-24 text-xs"
                        value={pref.quietHoursStart}
                        onChange={(e) =>
                          handleSavePref({ ...pref, quietHoursStart: e.target.value })
                        }
                      />
                      <span className="text-xs text-[var(--text-secondary)]">to</span>
                      <Input
                        type="time"
                        aria-label={`${pref.category} quiet hours end`}
                        className="h-8 w-24 text-xs"
                        value={pref.quietHoursEnd}
                        onChange={(e) => handleSavePref({ ...pref, quietHoursEnd: e.target.value })}
                      />
                    </div>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ))}
        </TabsContent>
      </Tabs>
    </div>
  );
}
