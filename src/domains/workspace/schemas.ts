import { z } from "zod";

export const WORKSPACE_ROLE_RANK = {
  VIEWER: 1,
  MEMBER: 2,
  ADMIN: 3,
  OWNER: 4,
} as const;

export type WorkspaceRoleValue = keyof typeof WORKSPACE_ROLE_RANK;

export function hasRequiredRole(
  actualRole: WorkspaceRoleValue,
  minimumRole: WorkspaceRoleValue,
): boolean {
  return WORKSPACE_ROLE_RANK[actualRole] >= WORKSPACE_ROLE_RANK[minimumRole];
}

export function normalizeWorkspaceSlug(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42);
  return base || "workspace";
}

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2, "Workspace name must be at least 2 characters.").max(60),
  type: z.enum(["SHARED"]).default("SHARED"),
});

export const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(2, "Workspace name must be at least 2 characters.").max(60),
});

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;
