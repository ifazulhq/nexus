import { z } from "zod";

export const analyzeSecuritySchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    targetType: z.enum(["url", "message"]),
    targetValue: z.string().trim().min(4).max(4000),
  })
  .strict();
