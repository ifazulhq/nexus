import { describe, expect, it } from "vitest";
import { sanitizeNextPath } from "@/lib/security/redirect";
import { InMemoryRateLimiter } from "@/lib/security/rate-limit";
import {
  completeOnboardingSchema,
  isValidIanaTimezone,
  updateProfileSchema,
} from "@/domains/identity/schemas";
import { hasRequiredRole, normalizeWorkspaceSlug } from "@/domains/workspace/schemas";

describe("Open-redirect protection", () => {
  it("allows safe internal relative paths", () => {
    expect(sanitizeNextPath("/overview")).toBe("/overview");
    expect(sanitizeNextPath("/settings?tab=security")).toBe("/settings?tab=security");
  });

  it("blocks external, protocol-relative, backslash, and auth-loop redirects", () => {
    expect(sanitizeNextPath("https://evil.example/steal")).toBe("/overview");
    expect(sanitizeNextPath("//evil.example/path")).toBe("/overview");
    expect(sanitizeNextPath("/\\evil.example")).toBe("/overview");
    expect(sanitizeNextPath("/sign-in")).toBe("/overview");
    expect(sanitizeNextPath("/register")).toBe("/overview");
  });
});

describe("Workspace RBAC helpers", () => {
  it("enforces role rank ordering strictly", () => {
    expect(hasRequiredRole("OWNER", "OWNER")).toBe(true);
    expect(hasRequiredRole("OWNER", "ADMIN")).toBe(true);
    expect(hasRequiredRole("ADMIN", "OWNER")).toBe(false);
    expect(hasRequiredRole("ADMIN", "MEMBER")).toBe(true);
    expect(hasRequiredRole("MEMBER", "ADMIN")).toBe(false);
    expect(hasRequiredRole("VIEWER", "MEMBER")).toBe(false);
    expect(hasRequiredRole("VIEWER", "VIEWER")).toBe(true);
  });

  it("normalizes workspace slugs safely", () => {
    expect(normalizeWorkspaceSlug("My Household & Trips!")).toBe("my-household-trips");
    expect(normalizeWorkspaceSlug("!!!")).toBe("workspace");
  });
});

describe("Identity validation schemas", () => {
  it("validates IANA timezones accurately", () => {
    expect(isValidIanaTimezone("UTC")).toBe(true);
    expect(isValidIanaTimezone("Asia/Kolkata")).toBe(true);
    expect(isValidIanaTimezone("Mars/Olympus_Mons")).toBe(false);
  });

  it("accepts valid onboarding and profile payloads and rejects bad values", () => {
    expect(
      completeOnboardingSchema.safeParse({
        displayName: "Ifazul",
        locale: "en-IN",
        timezone: "Asia/Kolkata",
        dateFormat: "dd/MM/yyyy",
        timeFormat: "HOUR_24",
        weekStart: "MONDAY",
        selectedModules: ["dashboard", "tasks"].filter((x) => x !== "tasks"),
        initialWidgets: ["daily_briefing", "agenda"],
        aiMemoryAcknowledged: true,
      }).success,
    ).toBe(true);

    expect(updateProfileSchema.safeParse({ timezone: "Invalid/Zone" }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ locale: "english" }).success).toBe(false);
  });
});

describe("InMemoryRateLimiter", () => {
  it("allows requests within window and rejects excess with retry-after", () => {
    const limiter = new InMemoryRateLimiter();
    expect(limiter.check("u1", 2, 10_000, 1000).allowed).toBe(true);
    expect(limiter.check("u1", 2, 10_000, 2000).allowed).toBe(true);
    const blocked = limiter.check("u1", 2, 10_000, 3000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(8);

    // Resets cleanly after window expires
    expect(limiter.check("u1", 2, 10_000, 11_001).allowed).toBe(true);
  });
});
