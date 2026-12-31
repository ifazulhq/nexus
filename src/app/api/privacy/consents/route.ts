import { z } from "zod";
import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin, requireSession } from "@/lib/auth/guard";
import {
  CONSENT_DEFINITIONS,
  listUserConsents,
  upsertUserConsent,
  type ConsentKey,
} from "@/domains/privacy/service";

export const dynamic = "force-dynamic";

const keys = CONSENT_DEFINITIONS.map((d) => d.key) as [ConsentKey, ...ConsentKey[]];

const upsertSchema = z.object({
  key: z.enum(keys),
  granted: z.boolean(),
  note: z.string().trim().max(300).optional(),
});

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const session = await requireSession(request.headers);
    const items = await listUserConsents(session.userId);
    return jsonSuccess({ items }, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function PUT(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const session = await requireSession(request.headers);
    const body = await request.json();
    const parsed = upsertSchema.parse(body);
    const updated = await upsertUserConsent({
      userId: session.userId,
      key: parsed.key,
      granted: parsed.granted,
      note: parsed.note,
      requestId,
    });
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
