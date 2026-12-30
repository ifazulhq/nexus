import { describe, expect, it } from "vitest";
import { getFeatureAvailability, isNonPlaceholderSecret, parseServerEnv } from "@/lib/env";

describe("Environment validation", () => {
  it("applies safe defaults when optional keys are omitted", () => {
    const env = parseServerEnv({});
    expect(env.NODE_ENV).toBe("development");
    expect(env.STORAGE_DRIVER).toBe("local");
    expect(env.DATABASE_URL).toBe("");
    const availability = getFeatureAvailability(env);
    expect(availability.databaseConfigured).toBe(false);
    expect(availability.authConfigured).toBe(false);
    expect(availability.aiConfigured).toEqual({ gemini: false, openai: false });
    expect(availability.redisConfigured).toBe(false);
    expect(availability.emailConfigured).toBe(false);
  });

  it("treats placeholder secrets as unconfigured", () => {
    expect(isNonPlaceholderSecret("replace-with-a-long-random-secret")).toBe(false);
    expect(isNonPlaceholderSecret("   ")).toBe(false);
    expect(isNonPlaceholderSecret("a-real-random-secret-value-123456")).toBe(true);
  });

  it("fails with variable names only and never leaks raw invalid values", () => {
    const sensitiveBadValue = "not-a-url-secret-value-999";
    expect(() =>
      parseServerEnv({
        NEXT_PUBLIC_APP_URL: sensitiveBadValue,
      }),
    ).toThrow(/NEXT_PUBLIC_APP_URL/);
    expect(() =>
      parseServerEnv({
        NEXT_PUBLIC_APP_URL: sensitiveBadValue,
      }),
    ).not.toThrow(/999/);
  });
});
