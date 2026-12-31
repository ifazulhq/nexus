import { z } from "zod";

export const assignableRoleSchema = z.enum(["ADMIN", "MEMBER", "VIEWER"]);

export const createInvitationSchema = z
  .object({
    email: z.string().trim().toLowerCase().email("Enter a valid email address."),
    role: assignableRoleSchema.default("MEMBER"),
    expiresInDays: z.number().int().min(1).max(30).default(7),
  })
  .strict();

export const acceptInvitationSchema = z
  .object({
    token: z.string().trim().min(12, "Invitation token is required.").max(180),
  })
  .strict();

export const updateMemberRoleSchema = z
  .object({
    role: assignableRoleSchema,
  })
  .strict();

export const transferOwnershipSchema = z
  .object({
    newOwnerUserId: z.string().trim().min(1),
    confirm: z.literal(true, {
      message: "Confirm ownership transfer before proceeding.",
    }),
  })
  .strict();
