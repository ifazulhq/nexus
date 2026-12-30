"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Monitor, Trash2 } from "lucide-react";
import { authClient } from "@/lib/auth/client";
import { DATE_FORMATS } from "@/domains/identity/schemas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";

const TIMEZONE_OPTIONS = [
  "UTC",
  "Asia/Kolkata",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Asia/Tokyo",
  "Asia/Singapore",
  "Australia/Sydney",
];

export interface SettingsSessionItem {
  id: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  ipAddress: string | null;
  userAgent: string | null;
  isCurrent: boolean;
}

interface SettingsClientProps {
  email: string;
  initialDisplayName: string;
  initialLocale: string;
  initialTimezone: string;
  initialDateFormat: (typeof DATE_FORMATS)[number];
  initialTimeFormat: "HOUR_12" | "HOUR_24";
  initialWeekStart: "MONDAY" | "SUNDAY" | "SATURDAY";
  initialSessions: SettingsSessionItem[];
}

export function SettingsClient(props: SettingsClientProps) {
  const router = useRouter();
  const [displayName, setDisplayName] = React.useState(props.initialDisplayName);
  const [locale, setLocale] = React.useState(props.initialLocale);
  const [timezone, setTimezone] = React.useState(props.initialTimezone);
  const [dateFormat, setDateFormat] = React.useState(props.initialDateFormat);
  const [timeFormat, setTimeFormat] = React.useState(props.initialTimeFormat);
  const [weekStart, setWeekStart] = React.useState(props.initialWeekStart);
  const [profileStatus, setProfileStatus] = React.useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [isSavingProfile, setIsSavingProfile] = React.useState(false);

  const [sessions, setSessions] = React.useState(props.initialSessions);
  const [revokeTarget, setRevokeTarget] = React.useState<SettingsSessionItem | null>(null);
  const [isRevoking, setIsRevoking] = React.useState(false);
  const [securityStatus, setSecurityStatus] = React.useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [isChangingPassword, setIsChangingPassword] = React.useState(false);

  const tzOptions = TIMEZONE_OPTIONS.includes(timezone)
    ? TIMEZONE_OPTIONS
    : [timezone, ...TIMEZONE_OPTIONS];

  async function handleSaveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileStatus(null);
    setIsSavingProfile(true);
    try {
      const response = await fetch("/api/me", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: displayName.trim(),
          locale,
          timezone,
          dateFormat,
          timeFormat,
          weekStart,
        }),
      });
      const json = await response.json();
      if (!response.ok) {
        setProfileStatus({
          kind: "error",
          text: json?.error?.message ?? "Unable to save profile changes.",
        });
        return;
      }
      setProfileStatus({ kind: "success", text: "Profile preferences saved." });
      router.refresh();
    } catch {
      setProfileStatus({ kind: "error", text: "Network error while saving profile changes." });
    } finally {
      setIsSavingProfile(false);
    }
  }

  async function handleConfirmRevoke() {
    if (!revokeTarget) return;
    setSecurityStatus(null);
    setIsRevoking(true);
    try {
      const response = await fetch(`/api/me/sessions/${revokeTarget.id}`, {
        method: "DELETE",
      });
      const json = await response.json();
      if (!response.ok) {
        setSecurityStatus({
          kind: "error",
          text: json?.error?.message ?? "Unable to revoke session.",
        });
        return;
      }
      setSessions((prev) => prev.filter((item) => item.id !== revokeTarget.id));
      setSecurityStatus({
        kind: "success",
        text: revokeTarget.isCurrent
          ? "Current session revoked. Refresh to sign in again."
          : "Session revoked immediately.",
      });
      setRevokeTarget(null);
    } catch {
      setSecurityStatus({ kind: "error", text: "Network error while revoking session." });
    } finally {
      setIsRevoking(false);
    }
  }

  async function handleChangePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSecurityStatus(null);
    if (newPassword.length < 10) {
      setSecurityStatus({
        kind: "error",
        text: "New password must be at least 10 characters long.",
      });
      return;
    }

    setIsChangingPassword(true);
    try {
      const result = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: false,
      });
      if (result.error) {
        setSecurityStatus({
          kind: "error",
          text: result.error.message ?? "Unable to change password.",
        });
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setSecurityStatus({ kind: "success", text: "Password updated successfully." });
    } catch {
      setSecurityStatus({ kind: "error", text: "Network error while changing password." });
    } finally {
      setIsChangingPassword(false);
    }
  }

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Settings & privacy
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Manage your profile, locale, active sessions, password, and personal data export.
        </p>
      </div>

      <Tabs defaultValue="profile">
        <TabsList>
          <TabsTrigger value="profile">Profile & Preferences</TabsTrigger>
          <TabsTrigger value="security">Security & Sessions</TabsTrigger>
          <TabsTrigger value="privacy">Privacy & Export</TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <Card>
            <form onSubmit={handleSaveProfile}>
              <CardHeader>
                <CardTitle>Profile preferences</CardTitle>
                <CardDescription>Signed in as {props.email}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                {profileStatus ? (
                  <div
                    role={profileStatus.kind === "error" ? "alert" : "status"}
                    className={`rounded-[var(--radius-md)] border px-3 py-2 text-sm sm:col-span-2 ${
                      profileStatus.kind === "error"
                        ? "border-[#f6c4c4] bg-[var(--danger-soft)] text-[var(--danger-hover)]"
                        : "border-[#b8efe2] bg-[var(--success-soft)] text-[var(--success-text)]"
                    }`}
                  >
                    {profileStatus.text}
                  </div>
                ) : null}

                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="settings-name">Display name</Label>
                  <Input
                    id="settings-name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                  />
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="settings-locale">Locale</Label>
                  <Select value={locale} onValueChange={setLocale}>
                    <SelectTrigger id="settings-locale">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="en-US">English (US)</SelectItem>
                      <SelectItem value="en-GB">English (UK)</SelectItem>
                      <SelectItem value="en-IN">English (India)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="settings-tz">Timezone (IANA)</Label>
                  <Select value={timezone} onValueChange={setTimezone}>
                    <SelectTrigger id="settings-tz">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {tzOptions.map((tz) => (
                        <SelectItem key={tz} value={tz}>
                          {tz}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="settings-date">Date format</Label>
                  <Select
                    value={dateFormat}
                    onValueChange={(value) => setDateFormat(value as (typeof DATE_FORMATS)[number])}
                  >
                    <SelectTrigger id="settings-date">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DATE_FORMATS.map((fmt) => (
                        <SelectItem key={fmt} value={fmt}>
                          {fmt}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="settings-time">Time format</Label>
                  <Select
                    value={timeFormat}
                    onValueChange={(value) => setTimeFormat(value as "HOUR_12" | "HOUR_24")}
                  >
                    <SelectTrigger id="settings-time">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="HOUR_24">24-hour</SelectItem>
                      <SelectItem value="HOUR_12">12-hour</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="settings-week">Week starts on</Label>
                  <Select
                    value={weekStart}
                    onValueChange={(value) =>
                      setWeekStart(value as "MONDAY" | "SUNDAY" | "SATURDAY")
                    }
                  >
                    <SelectTrigger id="settings-week">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MONDAY">Monday</SelectItem>
                      <SelectItem value="SUNDAY">Sunday</SelectItem>
                      <SelectItem value="SATURDAY">Saturday</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
              <CardFooter>
                <Button type="submit" isLoading={isSavingProfile}>
                  Save changes
                </Button>
              </CardFooter>
            </form>
          </Card>
        </TabsContent>

        <TabsContent value="security" className="grid gap-6">
          {securityStatus ? (
            <div
              role={securityStatus.kind === "error" ? "alert" : "status"}
              className={`rounded-[var(--radius-md)] border px-4 py-2.5 text-sm ${
                securityStatus.kind === "error"
                  ? "border-[#f6c4c4] bg-[var(--danger-soft)] text-[var(--danger-hover)]"
                  : "border-[#b8efe2] bg-[var(--success-soft)] text-[var(--success-text)]"
              }`}
            >
              {securityStatus.text}
            </div>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Active sessions</CardTitle>
              <CardDescription>
                Sessions are stored in PostgreSQL and revoked immediately when removed.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2.5">
              {sessions.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)]">No active sessions found.</p>
              ) : (
                sessions.map((session) => (
                  <div
                    key={session.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3"
                  >
                    <div className="flex items-start gap-3">
                      <Monitor
                        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                        aria-hidden="true"
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-[var(--text-primary)]">
                            {session.userAgent ? session.userAgent.slice(0, 64) : "Browser session"}
                          </span>
                          {session.isCurrent ? <Badge variant="success">Current</Badge> : null}
                        </div>
                        <p className="mt-0.5 text-xs text-[var(--text-secondary)] tabular-nums">
                          IP: {session.ipAddress ?? "unknown"} · Updated{" "}
                          {session.updatedAt.slice(0, 16).replace("T", " ")} UTC
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setRevokeTarget(session)}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Revoke
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <form onSubmit={handleChangePassword}>
              <CardHeader>
                <CardTitle>Change password</CardTitle>
                <CardDescription>Minimum 10 characters.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="pw-current">Current password</Label>
                  <Input
                    id="pw-current"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="pw-new">New password</Label>
                  <Input
                    id="pw-new"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={10}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </div>
              </CardContent>
              <CardFooter>
                <Button type="submit" isLoading={isChangingPassword}>
                  Update password
                </Button>
              </CardFooter>
            </form>
          </Card>
        </TabsContent>

        <TabsContent value="privacy" className="grid gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Export your data</CardTitle>
              <CardDescription>
                Download your identity, profile preferences, workspaces, and recent audit events as
                JSON. Cross-domain export expands in Phase B5 as new modules land.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-3">
              <Button asChild variant="secondary" size="sm">
                <a href="/api/me/export" download>
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Download account JSON export
                </a>
              </Button>
              <Button asChild variant="ghost" size="sm">
                <Link href="/onboarding">Review onboarding preferences</Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Account deletion (planned Phase B5)</CardTitle>
              <CardDescription>
                Full account deletion with documented cascade across tasks, finance, documents, and
                embeddings lands in Phase B5 alongside the full privacy lifecycle.
              </CardDescription>
            </CardHeader>
          </Card>
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        onOpenChange={(open) => !open && setRevokeTarget(null)}
        title="Revoke session?"
        description={
          revokeTarget?.isCurrent
            ? "Revoking your current session will immediately sign you out."
            : "This device will immediately lose access and must sign in again."
        }
        confirmLabel="Revoke session"
        destructive
        isConfirming={isRevoking}
        onConfirm={handleConfirmRevoke}
      />
    </div>
  );
}
