import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { AppError } from "@/lib/api/response";
import { getServerEnv, isNonPlaceholderSecret } from "@/lib/env";

const ENVELOPE_VERSION = "v1";
const IV_LENGTH_BYTES = 12;
const TAG_LENGTH_BYTES = 16;

function decodeEncryptionKey(rawKey?: string): Buffer {
  const keyStr = (rawKey ?? getServerEnv().ENCRYPTION_KEY).trim();
  if (!isNonPlaceholderSecret(keyStr)) {
    throw new AppError(
      "INTERNAL_ERROR",
      "ENCRYPTION_KEY is not configured. Set a 32-byte base64 or hex key in .env.",
      503,
    );
  }

  let keyBuf: Buffer;
  if (/^[a-fA-F0-9]{64}$/.test(keyStr)) {
    keyBuf = Buffer.from(keyStr, "hex");
  } else {
    keyBuf = Buffer.from(keyStr, "base64");
  }

  if (keyBuf.length !== 32) {
    throw new AppError(
      "INTERNAL_ERROR",
      "ENCRYPTION_KEY must decode to exactly 32 bytes (256 bits) for AES-256-GCM.",
      500,
    );
  }
  return keyBuf;
}

export function isEncryptionKeyValid(rawKey?: string): boolean {
  try {
    decodeEncryptionKey(rawKey);
    return true;
  } catch {
    return false;
  }
}

/**
 * Encrypts sensitive strings (e.g. OAuth tokens, PKCE verifiers) with AES-256-GCM.
 * Optional AAD binds ciphertext to `(userId, workspaceId, provider)` so row swapping fails.
 */
export function encryptSecret(plaintext: string, aad?: string, rawKey?: string): string {
  const key = decodeEncryptionKey(rawKey);
  const iv = randomBytes(IV_LENGTH_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  if (aad) {
    cipher.setAAD(Buffer.from(aad, "utf8"));
  }
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    ENVELOPE_VERSION,
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(":");
}

/**
 * Decrypts an AES-256-GCM v1 envelope and verifies integrity tag + optional AAD.
 */
export function decryptSecret(envelope: string, aad?: string, rawKey?: string): string {
  const parts = envelope.split(":");
  if (parts.length !== 4 || parts[0] !== ENVELOPE_VERSION) {
    throw new AppError(
      "INTERNAL_ERROR",
      "Corrupted or unsupported encrypted credential envelope.",
      500,
    );
  }
  const key = decodeEncryptionKey(rawKey);
  const iv = Buffer.from(parts[1]!, "base64url");
  const tag = Buffer.from(parts[2]!, "base64url");
  const ciphertext = Buffer.from(parts[3]!, "base64url");

  if (iv.length !== IV_LENGTH_BYTES || tag.length !== TAG_LENGTH_BYTES) {
    throw new AppError("INTERNAL_ERROR", "Invalid IV or authentication tag length.", 500);
  }

  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  if (aad) {
    decipher.setAAD(Buffer.from(aad, "utf8"));
  }
  try {
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString("utf8");
  } catch {
    throw new AppError(
      "INTERNAL_ERROR",
      "Failed to decrypt stored credential (wrong key, tampered payload, or mismatched context).",
      500,
    );
  }
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function constantTimeHexEqual(aHex: string, bHex: string): boolean {
  if (!/^[a-f0-9]+$/i.test(aHex) || !/^[a-f0-9]+$/i.test(bHex) || aHex.length !== bHex.length) {
    return false;
  }
  return timingSafeEqual(Buffer.from(aHex, "hex"), Buffer.from(bHex, "hex"));
}

export function createPkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256").update(codeVerifier, "ascii").digest("base64url");
  return { codeVerifier, codeChallenge };
}

export function buildCredentialAad(userId: string, workspaceId: string, provider: string): string {
  return `nexus:integration:${userId}:${workspaceId}:${provider}`;
}
