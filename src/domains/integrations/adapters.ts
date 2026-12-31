import { AppError } from "@/lib/api/response";
import { getServerEnv } from "@/lib/env";
import { getProviderOAuthCredentials, type IntegrationProviderSpec } from "./providers";

export interface OAuthTokenBundle {
  accessToken: string;
  refreshToken?: string | null;
  tokenType?: string;
  expiresAtIso?: string | null;
  accountEmail?: string | null;
}

export interface SyncedExternalEvent {
  externalProviderId: string;
  title: string;
  description?: string | null;
  location?: string | null;
  startAt: string;
  endAt: string;
  timezone: string;
  isAllDay: boolean;
  status: "CONFIRMED" | "TENTATIVE" | "CANCELLED";
}

export interface IntegrationSyncResult {
  nextCursor: string | null;
  events: SyncedExternalEvent[];
  metadataCount: number;
  note: string;
}

export interface IntegrationAdapter {
  buildAuthorizationUrl(input: {
    spec: IntegrationProviderSpec;
    redirectUri: string;
    state: string;
    codeChallenge: string;
  }): string;
  exchangeCode(input: {
    spec: IntegrationProviderSpec;
    code: string;
    redirectUri: string;
    codeVerifier: string;
  }): Promise<OAuthTokenBundle>;
  refreshToken(input: {
    spec: IntegrationProviderSpec;
    refreshToken: string;
  }): Promise<OAuthTokenBundle>;
  sync(input: {
    spec: IntegrationProviderSpec;
    accessToken: string;
    cursor: string | null;
  }): Promise<IntegrationSyncResult>;
  revoke(input: { spec: IntegrationProviderSpec; token: string }): Promise<void>;
}

function getOAuthEndpoints(family: "google" | "microsoft") {
  if (family === "google") {
    return {
      auth: "https://accounts.google.com/o/oauth2/v2/auth",
      token: "https://oauth2.googleapis.com/token",
      revoke: "https://oauth2.googleapis.com/revoke",
    };
  }
  return {
    auth: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    token: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    revoke: null,
  };
}

class LiveOAuthIntegrationAdapter implements IntegrationAdapter {
  buildAuthorizationUrl(input: {
    spec: IntegrationProviderSpec;
    redirectUri: string;
    state: string;
    codeChallenge: string;
  }): string {
    if (!input.spec.oauthFamily) {
      throw new AppError("VALIDATION_ERROR", `${input.spec.name} OAuth is not implemented.`, 400);
    }
    const creds = getProviderOAuthCredentials(input.spec);
    if (!creds.configured) {
      throw new AppError(
        "VALIDATION_ERROR",
        `${input.spec.name} credentials are not configured in .env.`,
        400,
      );
    }
    const ep = getOAuthEndpoints(input.spec.oauthFamily);
    const params = new URLSearchParams({
      client_id: creds.clientId,
      redirect_uri: input.redirectUri,
      response_type: "code",
      scope: input.spec.scopes.map((s) => s.scope).join(" "),
      state: input.state,
      code_challenge: input.codeChallenge,
      code_challenge_method: "S256",
    });
    if (input.spec.oauthFamily === "google") {
      params.set("access_type", "offline");
      params.set("prompt", "consent");
    }
    return `${ep.auth}?${params.toString()}`;
  }

  async exchangeCode(input: {
    spec: IntegrationProviderSpec;
    code: string;
    redirectUri: string;
    codeVerifier: string;
  }): Promise<OAuthTokenBundle> {
    if (!input.spec.oauthFamily) {
      throw new AppError("VALIDATION_ERROR", "Unsupported provider.", 400);
    }
    const creds = getProviderOAuthCredentials(input.spec);
    const ep = getOAuthEndpoints(input.spec.oauthFamily);

    const body = new URLSearchParams({
      grant_type: "authorization_code",
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      code: input.code,
      redirect_uri: input.redirectUri,
      code_verifier: input.codeVerifier,
    });

    const res = await fetch(ep.token, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    if (!res.ok) {
      throw new AppError("UNAUTHORIZED", `OAuth token exchange failed (${res.status}).`, 401);
    }
    const json = (await res.json()) as {
      access_token: string;
      refresh_token?: string;
      token_type?: string;
      expires_in?: number;
    };

    return {
      accessToken: json.access_token,
      refreshToken: json.refresh_token ?? null,
      tokenType: json.token_type ?? "Bearer",
      expiresAtIso: json.expires_in
        ? new Date(Date.now() + json.expires_in * 1000).toISOString()
        : null,
      accountEmail: null,
    };
  }

  async refreshToken(input: {
    spec: IntegrationProviderSpec;
    refreshToken: string;
  }): Promise<OAuthTokenBundle> {
    if (!input.spec.oauthFamily) {
      throw new AppError("VALIDATION_ERROR", "Unsupported provider.", 400);
    }
    const creds = getProviderOAuthCredentials(input.spec);
    const ep = getOAuthEndpoints(input.spec.oauthFamily);
    const body = new URLSearchParams({
      grant_type: "refresh_token",
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      refresh_token: input.refreshToken,
    });

    const res = await fetch(ep.token, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    if (!res.ok) {
      throw new AppError(
        "UNAUTHORIZED",
        `Token refresh failed (${res.status}); reauth required.`,
        401,
      );
    }
    const json = (await res.json()) as {
      access_token: string;
      refresh_token?: string;
      token_type?: string;
      expires_in?: number;
    };

    return {
      accessToken: json.access_token,
      refreshToken: json.refresh_token ?? input.refreshToken,
      tokenType: json.token_type ?? "Bearer",
      expiresAtIso: json.expires_in
        ? new Date(Date.now() + json.expires_in * 1000).toISOString()
        : null,
    };
  }

  async sync(input: {
    spec: IntegrationProviderSpec;
    accessToken: string;
    cursor: string | null;
  }): Promise<IntegrationSyncResult> {
    const authHeader = { authorization: `Bearer ${input.accessToken}` };

    if (input.spec.id === "google_calendar") {
      const url = new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events");
      url.searchParams.set("singleEvents", "true");
      url.searchParams.set("maxResults", "50");
      if (input.cursor) {
        url.searchParams.set("syncToken", input.cursor);
      } else {
        url.searchParams.set("timeMin", new Date(Date.now() - 7 * 86_400_000).toISOString());
      }
      const res = await fetch(url.toString(), { headers: authHeader });
      if (res.status === 410 && input.cursor) {
        // Expired Google syncToken -> reset cursor safely for full incremental rebuild
        return this.sync({ ...input, cursor: null });
      }
      if (res.status === 401) {
        throw new AppError("UNAUTHORIZED", "Google token expired; please reconnect.", 401);
      }
      if (!res.ok) {
        throw new AppError("INTERNAL_ERROR", `Google Calendar sync failed (${res.status}).`, 502);
      }
      const json = (await res.json()) as {
        nextSyncToken?: string;
        items?: Array<{
          id?: string;
          summary?: string;
          description?: string;
          location?: string;
          status?: string;
          start?: { dateTime?: string; date?: string; timeZone?: string };
          end?: { dateTime?: string; date?: string; timeZone?: string };
        }>;
      };
      const events: SyncedExternalEvent[] = [];
      for (const item of json.items ?? []) {
        if (!item.id) continue;
        const startRaw = item.start?.dateTime ?? item.start?.date;
        const endRaw = item.end?.dateTime ?? item.end?.date;
        if (!startRaw || !endRaw) continue;
        events.push({
          externalProviderId: `gcal:${item.id}`,
          title: (item.summary ?? "Untitled event").slice(0, 200),
          description: item.description?.slice(0, 4000) ?? null,
          location: item.location?.slice(0, 300) ?? null,
          startAt: new Date(startRaw).toISOString(),
          endAt: new Date(endRaw).toISOString(),
          timezone: item.start?.timeZone ?? "UTC",
          isAllDay: Boolean(item.start?.date && !item.start?.dateTime),
          status:
            item.status === "cancelled"
              ? "CANCELLED"
              : item.status === "tentative"
                ? "TENTATIVE"
                : "CONFIRMED",
        });
      }
      return {
        nextCursor: json.nextSyncToken ?? input.cursor,
        events,
        metadataCount: events.length,
        note: `Synced ${events.length} Google Calendar event(s).`,
      };
    }

    if (input.spec.id === "microsoft_calendar") {
      const targetUrl =
        input.cursor ||
        `https://graph.microsoft.com/v1.0/me/calendarView/delta?startDateTime=${encodeURIComponent(
          new Date(Date.now() - 7 * 86_400_000).toISOString(),
        )}&endDateTime=${encodeURIComponent(new Date(Date.now() + 60 * 86_400_000).toISOString())}`;
      const res = await fetch(targetUrl, { headers: authHeader });
      if (res.status === 401) {
        throw new AppError("UNAUTHORIZED", "Microsoft token expired; please reconnect.", 401);
      }
      if (!res.ok) {
        throw new AppError("INTERNAL_ERROR", `Outlook Calendar sync failed (${res.status}).`, 502);
      }
      const json = (await res.json()) as {
        "@odata.deltaLink"?: string;
        value?: Array<{
          id?: string;
          subject?: string;
          isAllDay?: boolean;
          isCancelled?: boolean;
          location?: { displayName?: string };
          start?: { dateTime?: string; timeZone?: string };
          end?: { dateTime?: string; timeZone?: string };
        }>;
      };
      const events: SyncedExternalEvent[] = [];
      for (const item of json.value ?? []) {
        if (!item.id || !item.start?.dateTime || !item.end?.dateTime) continue;
        events.push({
          externalProviderId: `mscal:${item.id}`,
          title: (item.subject ?? "Untitled event").slice(0, 200),
          location: item.location?.displayName?.slice(0, 300) ?? null,
          startAt: new Date(`${item.start.dateTime}Z`).toISOString(),
          endAt: new Date(`${item.end.dateTime}Z`).toISOString(),
          timezone: item.start.timeZone ?? "UTC",
          isAllDay: Boolean(item.isAllDay),
          status: item.isCancelled ? "CANCELLED" : "CONFIRMED",
        });
      }
      return {
        nextCursor: json["@odata.deltaLink"] ?? input.cursor,
        events,
        metadataCount: events.length,
        note: `Synced ${events.length} Outlook Calendar event(s).`,
      };
    }

    if (input.spec.id === "gmail") {
      const url = "https://gmail.googleapis.com/gmail/v1/users/me/profile";
      const res = await fetch(url, { headers: authHeader });
      if (res.status === 401) {
        throw new AppError("UNAUTHORIZED", "Gmail token expired; please reconnect.", 401);
      }
      if (!res.ok) {
        throw new AppError("INTERNAL_ERROR", `Gmail sync failed (${res.status}).`, 502);
      }
      const json = (await res.json()) as { historyId?: string; messagesTotal?: number };
      return {
        nextCursor: json.historyId ?? input.cursor,
        events: [],
        metadataCount: json.messagesTotal ?? 0,
        note: "Updated Gmail history cursor (no full inbox bodies copied).",
      };
    }

    if (input.spec.id === "microsoft_mail") {
      const url = "https://graph.microsoft.com/v1.0/me/mailFolders/inbox";
      const res = await fetch(url, { headers: authHeader });
      if (res.status === 401) {
        throw new AppError("UNAUTHORIZED", "Microsoft Mail token expired; please reconnect.", 401);
      }
      if (!res.ok) {
        throw new AppError("INTERNAL_ERROR", `Microsoft Mail sync failed (${res.status}).`, 502);
      }
      const json = (await res.json()) as { totalItemCount?: number; unreadItemCount?: number };
      return {
        nextCursor: `unread:${json.unreadItemCount ?? 0}:${new Date().toISOString()}`,
        events: [],
        metadataCount: json.totalItemCount ?? 0,
        note: "Updated Outlook inbox metadata count (no message bodies copied).",
      };
    }

    throw new AppError(
      "VALIDATION_ERROR",
      `Sync adapter not implemented for ${input.spec.id}.`,
      400,
    );
  }

  async revoke(input: { spec: IntegrationProviderSpec; token: string }): Promise<void> {
    if (!input.spec.oauthFamily) return;
    const ep = getOAuthEndpoints(input.spec.oauthFamily);
    if (!ep.revoke) return;
    await fetch(`${ep.revoke}?token=${encodeURIComponent(input.token)}`, {
      method: "POST",
    }).catch(() => undefined);
  }
}

let testAdapterOverride: IntegrationAdapter | null = null;

/**
 * Allows automated tests to substitute a deterministic OAuth/sync adapter without live external APIs.
 */
export function setTestIntegrationAdapterOverride(adapter: IntegrationAdapter | null): void {
  testAdapterOverride = adapter;
}

export function getIntegrationAdapter(): IntegrationAdapter {
  return testAdapterOverride ?? new LiveOAuthIntegrationAdapter();
}

export function getIntegrationCallbackUrl(providerId: string): string {
  const base = getServerEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  return `${base}/api/integrations/${encodeURIComponent(providerId)}/callback`;
}
