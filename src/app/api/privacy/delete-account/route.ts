import { z } from "zod";
import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin, requireSession } from "@/lib/auth/guard";
import { deleteUserAccountWithCascade } from "@/domains/privacy/service";

export const dynamic = "force-dynamic";

const deleteSchema = z.object({
  confirmEmail: z.string().trim().email("Enter your account email."),
  confirmPhrase: z.string().trim(),
});

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const session = await requireSession(request.headers);
    const body = await request.json();
    const parsed = deleteSchema.parse(body);
    const result = await deleteUserAccountWithCascade({
      userId: session.userId,
      confirmEmail: parsed.confirmEmail,
      confirmPhrase: parsed.confirmPhrase,
      requestId,
    });
    return jsonSuccess(result, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
