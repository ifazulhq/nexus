import { afterEach, describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";

describe("GET /api/health", () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;

  afterEach(() => {
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });

  it("reports degraded (503) honestly when DATABASE_URL is not configured", async () => {
    delete process.env.DATABASE_URL;
    const res = await GET();
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.meta.requestId).toBeTruthy();
    expect(body.data.status).toBe("degraded");
    expect(body.data.checks.database.status).toBe("unconfigured");
    expect(body.data.capabilities.databaseConfigured).toBe(false);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
