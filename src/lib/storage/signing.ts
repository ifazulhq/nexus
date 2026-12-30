import { createHmac, timingSafeEqual } from "node:crypto";
import { AppError } from "@/lib/api/response";
import { getServerEnv, isNonPlaceholderSecret } from "@/lib/env";

export const DEFAULT_SIGNED_URL_TTL_SECONDS = 300; // 5 minutes

function getSigningSecret(): string {
  const env = getServerEnv();
  if (isNonPlaceholderSecret(env.STORAGE_SIGNING_SECRET)) {
    return env.STORAGE_SIGNING_SECRET;
  }
  if (isNonPlaceholderSecret(env.AUTH_SECRET)) {
    return env.AUTH_SECRET;
  }
  throw new AppError(
    "INTERNAL_ERROR",
    "Download signing secret is not configured on the server.",
    503,
  );
}

export function signDownloadToken(input: {
  documentId: string;
  userId: string;
  workspaceId: string;
  ttlSeconds?: number;
  nowMs?: number;
}): { exp: number; sig: string } {
  const nowSec = Math.floor((input.nowMs ?? Date.now()) / 1000);
  const exp = nowSec + (input.ttlSeconds ?? DEFAULT_SIGNED_URL_TTL_SECONDS);
  const payload = `${input.documentId}|${input.userId}|${input.workspaceId}|${exp}`;
  const sig = createHmac("sha256", getSigningSecret()).update(payload).digest("base64url");
  return { exp, sig };
}

export function verifyDownloadToken(input: {
  documentId: string;
  userId: string;
  workspaceId: string;
  expRaw: string | null;
  sigRaw: string | null;
  nowMs?: number;
}): boolean {
  if (!input.expRaw || !input.sigRaw || !/^\d+$/.test(input.expRaw)) {
    return false;
  }
  const exp = Number(input.expRaw);
  const nowSec = Math.floor((input.nowMs ?? Date.now()) / 1000);
  if (!Number.isSafeInteger(exp) || exp < nowSec) {
    return false;
  }
  const payload = `${input.documentId}|${input.userId}|${input.workspaceId}|${exp}`;
  const expected = createHmac("sha256", getSigningSecret()).update(payload).digest();
  let provided: Buffer;
  try {
    provided = Buffer.from(input.sigRaw, "base64url");
  } catch {
    return false;
  }
  if (provided.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(provided, expected);
}
