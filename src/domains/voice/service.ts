import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { recordAuditEvent } from "@/lib/audit";
import { constantTimeHexEqual } from "@/lib/crypto/envelope";
import { classifyVoiceCommand } from "./commands";

export async function getVoiceSnapshot(workspaceId: string, ownerUserId: string) {
  const transcripts = await db.voiceTranscript.findMany({
    where: { workspaceId, ownerUserId },
    orderBy: { createdAt: "desc" },
    take: 40,
  });

  return {
    transcripts: transcripts.map((t) => ({
      id: t.id,
      language: t.language,
      transcript: t.transcript,
      source: t.source,
      detectedIntent: t.detectedIntent,
      targetPath: t.targetPath,
      riskLevel: t.riskLevel,
      requiresApproval: t.requiresApproval,
      approvalHash: t.approvalHash,
      status: t.status,
      confirmedAt: t.confirmedAt ? t.confirmedAt.toISOString() : null,
      createdAt: t.createdAt.toISOString(),
    })),
    disclosure:
      "When using browser speech-to-text (Web Speech API), audio may be processed by your browser vendor's speech service. Saved transcripts remain strictly private to your account and can be deleted at any time. Sensitive voice commands require the same explicit approval gate as typed commands.",
  };
}

export async function recordVoiceTranscript(
  workspaceId: string,
  ownerUserId: string,
  input: { language: string; transcript: string; source: "web_speech" | "manual_input" },
) {
  const parsed = classifyVoiceCommand({
    transcript: input.transcript,
    workspaceId,
    userId: ownerUserId,
  });

  const row = await db.voiceTranscript.create({
    data: {
      workspaceId,
      ownerUserId,
      language: input.language,
      transcript: input.transcript,
      source: input.source,
      detectedIntent: parsed.intent,
      targetPath: parsed.targetPath,
      riskLevel: parsed.riskLevel,
      requiresApproval: parsed.requiresApproval,
      approvalHash: parsed.approvalHash,
      status: parsed.requiresApproval ? "AWAITING_APPROVAL" : "RECORDED",
    },
  });

  return {
    id: row.id,
    language: row.language,
    transcript: row.transcript,
    source: row.source,
    detectedIntent: row.detectedIntent,
    targetPath: row.targetPath,
    riskLevel: row.riskLevel,
    requiresApproval: row.requiresApproval,
    approvalHash: row.approvalHash,
    status: row.status,
    confirmedAt: null,
    createdAt: row.createdAt.toISOString(),
    reason: parsed.reason,
  };
}

export async function resolveVoiceCommand(
  workspaceId: string,
  ownerUserId: string,
  transcriptId: string,
  input: { approvalHash: string; decision: "confirm" | "dismiss" },
) {
  const existing = await db.voiceTranscript.findFirst({
    where: { id: transcriptId, workspaceId, ownerUserId },
  });
  if (!existing) throw new AppError("NOT_FOUND", "Voice transcript not found.", 404);
  if (existing.status !== "AWAITING_APPROVAL" || !existing.approvalHash) {
    throw new AppError("CONFLICT", "This voice command is not awaiting approval.", 409);
  }
  if (!constantTimeHexEqual(existing.approvalHash, input.approvalHash)) {
    throw new AppError(
      "CONFLICT",
      "Approval hash mismatch. Review the exact voice command before confirming.",
      409,
    );
  }

  const nextStatus = input.decision === "confirm" ? "CONFIRMED" : "DISMISSED";
  const updated = await db.voiceTranscript.update({
    where: { id: transcriptId },
    data: {
      status: nextStatus,
      confirmedAt: input.decision === "confirm" ? new Date() : null,
    },
  });

  await recordAuditEvent({
    workspaceId,
    actorUserId: ownerUserId,
    action: input.decision === "confirm" ? "voice.command_confirmed" : "voice.command_dismissed",
    entityType: "VoiceTranscript",
    entityId: transcriptId,
    result: "SUCCESS",
    metadata: { intent: existing.detectedIntent, riskLevel: existing.riskLevel },
  });

  return {
    id: updated.id,
    status: updated.status,
    confirmedAt: updated.confirmedAt ? updated.confirmedAt.toISOString() : null,
    note:
      input.decision === "confirm"
        ? "Approval recorded. No destructive or external action runs automatically from Voice — execute in the target module."
        : "Sensitive voice command dismissed.",
  };
}

export async function deleteVoiceTranscript(
  workspaceId: string,
  ownerUserId: string,
  transcriptId: string,
) {
  const existing = await db.voiceTranscript.findFirst({
    where: { id: transcriptId, workspaceId, ownerUserId },
    select: { id: true },
  });
  if (!existing) throw new AppError("NOT_FOUND", "Voice transcript not found.", 404);
  await db.voiceTranscript.delete({ where: { id: transcriptId } });
  return { deleted: true, id: transcriptId };
}
