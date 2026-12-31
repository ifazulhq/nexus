import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  buildCredentialAad,
  constantTimeHexEqual,
  createPkcePair,
  decryptSecret,
  encryptSecret,
  isEncryptionKeyValid,
  sha256Hex,
} from "@/lib/crypto/envelope";
import { INTEGRATION_PROVIDERS, getProviderSpec } from "@/domains/integrations/providers";

describe("Phase C3 AES-256-GCM envelope crypto & provider registry", () => {
  const keyB64 = randomBytes(32).toString("base64");
  const keyHex = randomBytes(32).toString("hex");
  const otherKey = randomBytes(32).toString("base64");

  it("encrypts and decrypts with both base64 and hex 32-byte keys", () => {
    const aad = buildCredentialAad("u1", "w1", "google_calendar");
    const secret = JSON.stringify({ accessToken: "ya29.test", refreshToken: "1//refresh" });

    const env1 = encryptSecret(secret, aad, keyB64);
    expect(env1.startsWith("v1:")).toBe(true);
    expect(env1).not.toContain("ya29.test");
    expect(decryptSecret(env1, aad, keyB64)).toBe(secret);

    const env2 = encryptSecret(secret, aad, keyHex);
    expect(decryptSecret(env2, aad, keyHex)).toBe(secret);

    expect(isEncryptionKeyValid(keyB64)).toBe(true);
    expect(isEncryptionKeyValid(keyHex)).toBe(true);
    expect(isEncryptionKeyValid("too-short")).toBe(false);
    expect(isEncryptionKeyValid("replace-with-32-byte-base64-key")).toBe(false);
  });

  it("rejects wrong key, tampered ciphertext, and swapped AAD context", () => {
    const aadA = buildCredentialAad("userA", "wsA", "google_calendar");
    const aadB = buildCredentialAad("userB", "wsA", "google_calendar");
    const env = encryptSecret("secret-token", aadA, keyB64);

    expect(() => decryptSecret(env, aadA, otherKey)).toThrow(/Failed to decrypt/i);
    expect(() => decryptSecret(env, aadB, keyB64)).toThrow(/Failed to decrypt/i);

    const parts = env.split(":");
    parts[3] = `${parts[3]!.slice(0, -2)}AA`;
    expect(() => decryptSecret(parts.join(":"), aadA, keyB64)).toThrow(/Failed to decrypt/i);
  });

  it("generates PKCE S256 pairs and constant-time SHA-256 checks", () => {
    const pair = createPkcePair();
    expect(pair.codeVerifier.length).toBeGreaterThanOrEqual(40);
    expect(pair.codeChallenge.length).toBeGreaterThanOrEqual(40);
    expect(constantTimeHexEqual(sha256Hex("abc"), sha256Hex("abc"))).toBe(true);
    expect(constantTimeHexEqual(sha256Hex("abc"), sha256Hex("abd"))).toBe(false);
  });

  it("registers least-privilege implemented providers and honest unconfigured slots", () => {
    expect(INTEGRATION_PROVIDERS.length).toBeGreaterThanOrEqual(12);
    expect(getProviderSpec("google_calendar")?.implemented).toBe(true);
    expect(getProviderSpec("gmail")?.implemented).toBe(true);
    expect(getProviderSpec("microsoft_calendar")?.implemented).toBe(true);
    expect(getProviderSpec("microsoft_mail")?.implemented).toBe(true);
    expect(getProviderSpec("dropbox")?.implemented).toBe(false);
    expect(getProviderSpec("github")?.implemented).toBe(false);
  });
});
