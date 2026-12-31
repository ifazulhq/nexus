import type { OAuthTokenBundle } from "@/domains/integrations/adapters";
import { db } from "@/lib/db";
import { buildCredentialAad, decryptSecret } from "@/lib/crypto/envelope";

export interface AuthorizedMessageSummary {
  provider: string;
  messageId: string;
  threadId: string;
  from: string;
  subject: string;
  date: string;
  snippet: string;
}

export interface MailSearchResult {
  connected: boolean;
  provider: string | null;
  accountEmail: string | null;
  sendCapable: boolean;
  items: AuthorizedMessageSummary[];
  note: string;
}

const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";

function headerValue(
  headers: Array<{ name?: string; value?: string }> | undefined,
  name: string,
): string {
  const found = headers?.find((h) => h.name?.toLowerCase() === name.toLowerCase());
  return found?.value?.trim() || "";
}

/**
 * Searches authorized email metadata strictly from an active OAuth connection.
 * Never fabricates messages and never stores full email bodies in NEXUS.
 */
export async function searchAuthorizedMessages(
  workspaceId: string,
  userId: string,
  query: string,
): Promise<MailSearchResult> {
  const conn = await db.integrationConnection.findFirst({
    where: {
      workspaceId,
      userId,
      provider: "gmail",
      status: "HEALTHY",
    },
  });

  if (!conn || !conn.encryptedCredentials) {
    return {
      connected: false,
      provider: null,
      accountEmail: null,
      sendCapable: false,
      items: [],
      note: "No healthy Gmail connection found in Integrations. Connect Gmail in /integrations to search authorized metadata.",
    };
  }

  const scopes = Array.isArray(conn.scopes) ? (conn.scopes as string[]) : [];
  const sendCapable = scopes.includes(GMAIL_SEND_SCOPE);

  const aad = buildCredentialAad(userId, workspaceId, conn.provider);
  let accessToken: string;
  try {
    const bundle = JSON.parse(decryptSecret(conn.encryptedCredentials, aad)) as OAuthTokenBundle;
    if (!bundle.accessToken) throw new Error("Missing accessToken");
    accessToken = bundle.accessToken;
  } catch {
    return {
      connected: true,
      provider: "gmail",
      accountEmail: conn.accountEmail,
      sendCapable,
      items: [],
      note: "Unable to decrypt stored Gmail token — reconnect Gmail in /integrations.",
    };
  }

  const qParam = encodeURIComponent(query.trim());
  const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=8${qParam ? `&q=${qParam}` : ""}`;

  try {
    const listRes = await fetch(listUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!listRes.ok) {
      return {
        connected: true,
        provider: "gmail",
        accountEmail: conn.accountEmail,
        sendCapable,
        items: [],
        note: `Gmail API returned HTTP ${listRes.status}. Token may have expired — run Sync now in /integrations.`,
      };
    }

    const listBody = (await listRes.json()) as {
      messages?: Array<{ id: string; threadId: string }>;
    };
    const refs = listBody.messages ?? [];
    const items: AuthorizedMessageSummary[] = [];

    for (const ref of refs.slice(0, 6)) {
      const metaRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (!metaRes.ok) continue;
      const meta = (await metaRes.json()) as {
        id?: string;
        threadId?: string;
        snippet?: string;
        payload?: { headers?: Array<{ name?: string; value?: string }> };
      };
      items.push({
        provider: "gmail",
        messageId: meta.id ?? ref.id,
        threadId: meta.threadId ?? ref.threadId,
        from: headerValue(meta.payload?.headers, "From") || "(unknown sender)",
        subject: headerValue(meta.payload?.headers, "Subject") || "(no subject)",
        date: headerValue(meta.payload?.headers, "Date") || "",
        snippet: (meta.snippet ?? "").slice(0, 200),
      });
    }

    return {
      connected: true,
      provider: "gmail",
      accountEmail: conn.accountEmail,
      sendCapable,
      items,
      note: sendCapable
        ? `Showing ${items.length} authorized message header(s).`
        : `Showing ${items.length} read-only Gmail header(s). Current OAuth scope is gmail.readonly — sending is disabled until gmail.send or SMTP is configured.`,
    };
  } catch {
    return {
      connected: true,
      provider: "gmail",
      accountEmail: conn.accountEmail,
      sendCapable,
      items: [],
      note: "Gmail network lookup failed cleanly. No cached or fabricated messages were substituted.",
    };
  }
}

export async function checkProviderSendCapability(
  workspaceId: string,
  userId: string,
  provider: string,
): Promise<{ canSend: boolean; reason: string }> {
  if (provider === "manual") {
    return {
      canSend: false,
      reason:
        "Manual drafts are not attached to an outbound mail provider. Copy the draft or connect a send-scoped provider; NEXUS will never falsely mark it sent.",
    };
  }
  const conn = await db.integrationConnection.findFirst({
    where: { workspaceId, userId, provider, status: "HEALTHY" },
    select: { scopes: true },
  });
  if (!conn) {
    return {
      canSend: false,
      reason: `No healthy ${provider} connection found. Draft was NOT sent.`,
    };
  }
  const scopes = Array.isArray(conn.scopes) ? (conn.scopes as string[]) : [];
  if (provider === "gmail" && !scopes.includes(GMAIL_SEND_SCOPE)) {
    return {
      canSend: false,
      reason:
        "Connected Gmail uses least-privilege read-only scope (gmail.readonly). Sending requires gmail.send — draft was NOT claimed as sent.",
    };
  }
  return {
    canSend: false,
    reason: `Outbound delivery adapter for ${provider} is not enabled in this local build. Draft was NOT claimed as sent.`,
  };
}
