import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { recordAuditEvent } from "@/lib/audit";
import { constantTimeHexEqual, sha256Hex } from "@/lib/crypto/envelope";
import { checkProviderSendCapability, searchAuthorizedMessages } from "./adapter";

function parseDateTime(raw: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return new Date(`${raw}T09:00:00.000Z`);
  const normalized = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(raw) ? `${raw}Z` : raw;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) throw new AppError("VALIDATION_ERROR", "Invalid date/time.", 400);
  return d;
}

export function computeDraftApprovalHash(input: {
  toAddress: string;
  subject: string;
  body: string;
  provider: string;
  externalThreadId: string | null;
}): string {
  const canonical = JSON.stringify({
    body: input.body.trim(),
    externalThreadId: input.externalThreadId ?? null,
    provider: input.provider,
    subject: input.subject.trim(),
    toAddress: input.toAddress.trim().toLowerCase(),
  });
  return sha256Hex(canonical);
}

/**
 * Deterministic thread summarizer & action-item extractor (works offline without AI).
 */
export function summarizeThreadDeterministic(threadText: string, sourceRef?: string | null) {
  const lines = threadText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const actionItems = lines
    .filter((l) =>
      /\b(please|can you|could you|need to|follow up|by \w+day|deadline|todo|action)\b/i.test(l),
    )
    .slice(0, 6);

  const preview = lines.slice(0, 3).join(" ").slice(0, 280);
  return {
    sourceRef: sourceRef ?? null,
    summary: preview.length > 0 ? preview : threadText.slice(0, 280),
    lineCount: lines.length,
    actionItems,
    method: "deterministic_offline",
  };
}

function serializeDraft(d: {
  id: string;
  provider: string;
  externalThreadId: string | null;
  externalMessageRef: string | null;
  toAddress: string;
  subject: string;
  body: string;
  summary: string | null;
  labels: Prisma.JsonValue;
  status: string;
  approvalHash: string | null;
  approvedAt: Date | null;
  sentProviderMessageId: string | null;
  sentAt: Date | null;
  sendError: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: d.id,
    provider: d.provider,
    externalThreadId: d.externalThreadId,
    externalMessageRef: d.externalMessageRef,
    toAddress: d.toAddress,
    subject: d.subject,
    body: d.body,
    summary: d.summary,
    labels: Array.isArray(d.labels) ? (d.labels as string[]) : [],
    status: d.status,
    approvalHash: d.approvalHash,
    approvedAt: d.approvedAt ? d.approvedAt.toISOString() : null,
    sentProviderMessageId: d.sentProviderMessageId,
    sentAt: d.sentAt ? d.sentAt.toISOString() : null,
    sendError: d.sendError,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  };
}

export async function getCommunicationSnapshot(workspaceId: string, ownerUserId: string) {
  const [drafts, followUps, contacts, mailConnections] = await Promise.all([
    db.communicationDraft.findMany({
      where: { workspaceId, ownerUserId },
      orderBy: { updatedAt: "desc" },
      take: 40,
    }),
    db.communicationFollowUp.findMany({
      where: { workspaceId, ownerUserId },
      orderBy: [{ completed: "asc" }, { dueAt: "asc" }],
      take: 40,
    }),
    db.communicationContact.findMany({
      where: { workspaceId, ownerUserId },
      orderBy: { name: "asc" },
      take: 50,
    }),
    db.integrationConnection.findMany({
      where: { workspaceId, userId: ownerUserId, provider: { in: ["gmail", "microsoft_mail"] } },
      select: { provider: true, accountEmail: true, status: true, scopes: true },
    }),
  ]);

  const providers = mailConnections.map((c) => {
    const scopes = Array.isArray(c.scopes) ? (c.scopes as string[]) : [];
    return {
      provider: c.provider,
      accountEmail: c.accountEmail,
      status: c.status,
      sendCapable:
        c.provider === "gmail" && scopes.includes("https://www.googleapis.com/auth/gmail.send"),
      readOnly: !scopes.includes("https://www.googleapis.com/auth/gmail.send"),
    };
  });

  return {
    drafts: drafts.map(serializeDraft),
    followUps: followUps.map((f) => ({
      id: f.id,
      draftId: f.draftId,
      title: f.title,
      contactLabel: f.contactLabel,
      provider: f.provider,
      externalMessageRef: f.externalMessageRef,
      dueAt: f.dueAt.toISOString(),
      timezone: f.timezone,
      completed: f.completed,
      completedAt: f.completedAt ? f.completedAt.toISOString() : null,
    })),
    contacts: contacts.map((c) => ({
      id: c.id,
      name: c.name,
      email: c.email,
      label: c.label,
      provider: c.provider,
      notes: c.notes,
    })),
    providers,
    policyNote:
      "Every outbound send requires an exact SHA-256 content-bound approval confirmation. NEXUS never marks a draft as sent unless a connected mail provider confirms delivery.",
  };
}

export async function searchAuthorizedInbox(
  workspaceId: string,
  ownerUserId: string,
  query: string,
) {
  return searchAuthorizedMessages(workspaceId, ownerUserId, query);
}

export async function createDraft(
  workspaceId: string,
  ownerUserId: string,
  input: {
    provider: string;
    externalThreadId?: string | null;
    externalMessageRef?: string | null;
    toAddress: string;
    subject: string;
    body: string;
    labels: string[];
  },
) {
  const approvalHash = computeDraftApprovalHash({
    toAddress: input.toAddress,
    subject: input.subject,
    body: input.body,
    provider: input.provider,
    externalThreadId: input.externalThreadId ?? null,
  });

  const row = await db.communicationDraft.create({
    data: {
      workspaceId,
      ownerUserId,
      provider: input.provider,
      externalThreadId: input.externalThreadId ?? null,
      externalMessageRef: input.externalMessageRef ?? null,
      toAddress: input.toAddress,
      subject: input.subject,
      body: input.body,
      labels: input.labels as unknown as Prisma.InputJsonValue,
      status: "PENDING_APPROVAL",
      approvalHash,
    },
  });
  return serializeDraft(row);
}

export async function updateDraft(
  workspaceId: string,
  ownerUserId: string,
  draftId: string,
  input: { toAddress?: string; subject?: string; body?: string; labels?: string[] },
) {
  const existing = await db.communicationDraft.findFirst({
    where: { id: draftId, workspaceId, ownerUserId },
  });
  if (!existing) throw new AppError("NOT_FOUND", "Draft not found.", 404);
  if (existing.status === "SENT") {
    throw new AppError("CONFLICT", "Cannot edit a draft that was already sent.", 409);
  }

  const nextTo = input.toAddress ?? existing.toAddress;
  const nextSubject = input.subject ?? existing.subject;
  const nextBody = input.body ?? existing.body;
  const nextHash = computeDraftApprovalHash({
    toAddress: nextTo,
    subject: nextSubject,
    body: nextBody,
    provider: existing.provider,
    externalThreadId: existing.externalThreadId,
  });

  const updated = await db.communicationDraft.update({
    where: { id: draftId },
    data: {
      toAddress: nextTo,
      subject: nextSubject,
      body: nextBody,
      labels: (input.labels ?? existing.labels) as Prisma.InputJsonValue,
      approvalHash: nextHash,
      status: "PENDING_APPROVAL",
      approvedAt: null,
      approvedByUserId: null,
      sendError: null,
    },
  });
  return serializeDraft(updated);
}

/**
 * Hash-bound approval gate before outbound send.
 * Refuses to claim SENT unless the real mail provider confirms a message ID.
 */
export async function attemptApprovedSendDraft(
  workspaceId: string,
  ownerUserId: string,
  draftId: string,
  approvalHash: string,
) {
  const draft = await db.communicationDraft.findFirst({
    where: { id: draftId, workspaceId, ownerUserId },
  });
  if (!draft) throw new AppError("NOT_FOUND", "Draft not found.", 404);
  if (draft.status === "SENT") {
    throw new AppError("CONFLICT", "Draft was already sent.", 409);
  }

  const currentHash = computeDraftApprovalHash({
    toAddress: draft.toAddress,
    subject: draft.subject,
    body: draft.body,
    provider: draft.provider,
    externalThreadId: draft.externalThreadId,
  });

  if (!constantTimeHexEqual(currentHash, approvalHash)) {
    throw new AppError(
      "CONFLICT",
      "Approval hash mismatch — draft content changed after review. Re-approve the updated draft before sending.",
      409,
    );
  }

  const cap = await checkProviderSendCapability(workspaceId, ownerUserId, draft.provider);
  if (!cap.canSend) {
    const blocked = await db.communicationDraft.update({
      where: { id: draftId },
      data: {
        status: "SEND_BLOCKED_SCOPE",
        approvedAt: new Date(),
        approvedByUserId: ownerUserId,
        sendError: cap.reason,
      },
    });
    await recordAuditEvent({
      workspaceId,
      actorUserId: ownerUserId,
      action: "communication.send_blocked_scope",
      entityType: "CommunicationDraft",
      entityId: draftId,
      result: "DENIED",
      metadata: { provider: draft.provider },
    });
    return {
      sent: false,
      draft: serializeDraft(blocked),
      message: cap.reason,
    };
  }

  // Real outbound adapter would only transition to SENT after receiving providerMessageId.
  throw new AppError("INTERNAL_ERROR", "No outbound provider configured.", 503);
}

export async function createFollowUp(
  workspaceId: string,
  ownerUserId: string,
  input: {
    draftId?: string | null;
    title: string;
    contactLabel?: string | null;
    provider: string;
    externalMessageRef?: string | null;
    dueAt: string;
    timezone: string;
  },
) {
  if (input.draftId) {
    const owned = await db.communicationDraft.findFirst({
      where: { id: input.draftId, workspaceId, ownerUserId },
      select: { id: true },
    });
    if (!owned) throw new AppError("NOT_FOUND", "Referenced draft not found.", 404);
  }

  const row = await db.communicationFollowUp.create({
    data: {
      workspaceId,
      ownerUserId,
      draftId: input.draftId ?? null,
      title: input.title,
      contactLabel: input.contactLabel ?? null,
      provider: input.provider,
      externalMessageRef: input.externalMessageRef ?? null,
      dueAt: parseDateTime(input.dueAt),
      timezone: input.timezone,
    },
  });
  return {
    id: row.id,
    draftId: row.draftId,
    title: row.title,
    contactLabel: row.contactLabel,
    provider: row.provider,
    externalMessageRef: row.externalMessageRef,
    dueAt: row.dueAt.toISOString(),
    timezone: row.timezone,
    completed: row.completed,
    completedAt: null,
  };
}

export async function toggleFollowUp(
  workspaceId: string,
  ownerUserId: string,
  id: string,
  completed: boolean,
) {
  const existing = await db.communicationFollowUp.findFirst({
    where: { id, workspaceId, ownerUserId },
    select: { id: true },
  });
  if (!existing) throw new AppError("NOT_FOUND", "Follow-up reminder not found.", 404);
  const updated = await db.communicationFollowUp.update({
    where: { id },
    data: { completed, completedAt: completed ? new Date() : null },
  });
  return {
    id: updated.id,
    completed: updated.completed,
    completedAt: updated.completedAt ? updated.completedAt.toISOString() : null,
  };
}

export async function createContact(
  workspaceId: string,
  ownerUserId: string,
  input: {
    name: string;
    email: string;
    label?: string | null;
    provider: string;
    notes?: string | null;
  },
) {
  const normalizedEmail = input.email.toLowerCase();
  const row = await db.communicationContact.upsert({
    where: {
      workspaceId_ownerUserId_email: {
        workspaceId,
        ownerUserId,
        email: normalizedEmail,
      },
    },
    update: {
      name: input.name,
      label: input.label ?? null,
      provider: input.provider,
      notes: input.notes ?? null,
    },
    create: {
      workspaceId,
      ownerUserId,
      name: input.name,
      email: normalizedEmail,
      label: input.label ?? null,
      provider: input.provider,
      notes: input.notes ?? null,
    },
  });
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    label: row.label,
    provider: row.provider,
    notes: row.notes,
  };
}
