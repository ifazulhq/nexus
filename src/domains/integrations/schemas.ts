import { z } from "zod";

export const connectIntegrationSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    consentAcknowledged: z.literal(true, {
      message: "Review and acknowledge the requested scopes before connecting.",
    }),
  })
  .strict();

export const integrationActionSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
  })
  .strict();
