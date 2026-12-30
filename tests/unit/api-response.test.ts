import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  AppError,
  handleRouteError,
  jsonError,
  jsonPaginated,
  jsonSuccess,
} from "@/lib/api/response";

describe("Standard API response envelopes", () => {
  it("returns data and requestId on success", async () => {
    const res = jsonSuccess({ ok: true }, { requestId: "req-1" });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBe("req-1");
    expect(await res.json()).toEqual({
      data: { ok: true },
      meta: { requestId: "req-1" },
    });
  });

  it("returns pagination metadata", async () => {
    const res = jsonPaginated(
      ["a", "b"],
      { nextCursor: "c", hasMore: true },
      { requestId: "req-2" },
    );
    expect(await res.json()).toEqual({
      data: ["a", "b"],
      meta: { requestId: "req-2", nextCursor: "c", hasMore: true },
    });
  });

  it("maps Zod errors to VALIDATION_ERROR with field messages", async () => {
    const schema = z.object({ title: z.string().min(3) });
    const parsed = schema.safeParse({ title: "a" });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;

    const res = handleRouteError(parsed.error, "req-val");
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.requestId).toBe("req-val");
    expect(body.error.details.fields.title).toBeDefined();
  });

  it("maps AppError cleanly and masks unknown internal errors", async () => {
    const appRes = handleRouteError(new AppError("FORBIDDEN", "Access denied.", 403), "req-403");
    expect(appRes.status).toBe(403);
    expect((await appRes.json()).error.code).toBe("FORBIDDEN");

    const unknownRes = handleRouteError(new Error("SELECT * FROM users secret stack"), "req-500");
    expect(unknownRes.status).toBe(500);
    const body = await unknownRes.json();
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(JSON.stringify(body)).not.toContain("SELECT");
  });

  it("creates error envelope directly", async () => {
    const res = jsonError("NOT_FOUND", "Item not found.", 404, { requestId: "req-404" });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: {
        code: "NOT_FOUND",
        message: "Item not found.",
        requestId: "req-404",
      },
    });
  });
});
