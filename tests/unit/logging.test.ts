import { describe, expect, it } from "vitest";
import { redactLogData, redactString } from "@/lib/logging";

describe("Structured log redaction", () => {
  it("redacts bearer tokens inside strings", () => {
    expect(redactString("Authorization failed for Bearer abc.def.ghi")).toBe(
      "Authorization failed for Bearer [REDACTED]",
    );
  });

  it("recursively redacts sensitive keys without mutating safe metadata", () => {
    const redacted = redactLogData({
      requestId: "req-123",
      password: "super-secret-password",
      nested: {
        apiKey: "sk-12345",
        refreshToken: "rt-67890",
        database_url: "postgresql://user:pass@host/db",
        action: "create_task",
      },
    });

    expect(redacted).toEqual({
      requestId: "req-123",
      password: "[REDACTED]",
      nested: {
        apiKey: "[REDACTED]",
        refreshToken: "[REDACTED]",
        database_url: "[REDACTED]",
        action: "create_task",
      },
    });
  });

  it("handles Error objects safely", () => {
    const err = new Error("Upstream failed with Bearer secret-token");
    expect(redactLogData(err)).toEqual({
      name: "Error",
      message: "Upstream failed with Bearer [REDACTED]",
    });
  });
});
