import { describe, expect, it } from "vitest";
import { canTransitionAutopilotRun } from "@/domains/autopilot/state-machine";
import {
  assertAllowedTextFileExtension,
  resolveSafeRelativePath,
} from "@/domains/autopilot/file-scope";
import {
  assertPublicAllowlistedUrl,
  detectBrowserSecurityGate,
} from "@/domains/autopilot/browser-guard";

describe("Phase E1 Autopilot state machine, file-scope sandbox & SSRF guards", () => {
  it("enforces valid Autopilot run lifecycle transitions", () => {
    expect(canTransitionAutopilotRun("PLAN_READY", "RUNNING")).toBe(true);
    expect(canTransitionAutopilotRun("RUNNING", "PAUSED")).toBe(true);
    expect(canTransitionAutopilotRun("PAUSED", "RUNNING")).toBe(true);
    expect(canTransitionAutopilotRun("RUNNING", "VERIFYING")).toBe(true);
    expect(canTransitionAutopilotRun("VERIFYING", "SUCCEEDED")).toBe(true);
    expect(canTransitionAutopilotRun("SUCCEEDED", "RUNNING")).toBe(false);
    expect(canTransitionAutopilotRun("CANCELLED", "RUNNING")).toBe(false);
  });

  it("blocks path traversal, absolute paths, dotfiles, null bytes & disallowed extensions", () => {
    const root = process.cwd();
    expect(() => resolveSafeRelativePath(root, "../secret.txt")).toThrow(/traversal/i);
    expect(() => resolveSafeRelativePath(root, "notes/../../.env")).toThrow(/traversal/i);
    expect(() => resolveSafeRelativePath(root, "/etc/passwd")).toThrow(/Absolute/i);
    expect(() => resolveSafeRelativePath(root, "C:\\Windows\\win.ini")).toThrow(/Absolute/i);
    expect(() => resolveSafeRelativePath(root, ".env.local")).toThrow(/denied/i);
    expect(() => resolveSafeRelativePath(root, "bad\0name.txt")).toThrow(/Null bytes/i);
    expect(() => assertAllowedTextFileExtension("payload.exe")).toThrow(/Unsupported/i);
    expect(() => assertAllowedTextFileExtension("notes/summary.md")).not.toThrow();
  });

  it("blocks SSRF private/loopback hosts, non-HTTPS, and ungranted domains; detects gates", () => {
    const allow = ["example.com"];
    expect(() => assertPublicAllowlistedUrl("http://example.com", allow)).toThrow(/https/i);
    expect(() => assertPublicAllowlistedUrl("https://127.0.0.1/", allow)).toThrow(/SSRF/i);
    expect(() => assertPublicAllowlistedUrl("https://localhost/", allow)).toThrow(/SSRF/i);
    expect(() => assertPublicAllowlistedUrl("https://169.254.169.254/", allow)).toThrow(/SSRF/i);
    expect(() => assertPublicAllowlistedUrl("https://192.168.1.1/", allow)).toThrow(/SSRF/i);
    expect(() => assertPublicAllowlistedUrl("https://evil.org/", allow)).toThrow(/allowlist/i);
    expect(assertPublicAllowlistedUrl("https://docs.example.com/page", allow).hostname).toBe(
      "docs.example.com",
    );

    expect(detectBrowserSecurityGate("Please verify you are human via Turnstile")).toMatch(
      /CAPTCHA/i,
    );
    expect(detectBrowserSecurityGate("Enter verification code for two-factor auth")).toMatch(
      /MFA/i,
    );
    expect(detectBrowserSecurityGate("Normal documentation page")).toBeNull();
  });
});
