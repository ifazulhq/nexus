import { lstat, realpath } from "node:fs/promises";
import path from "node:path";
import { AppError } from "@/lib/api/response";

const ALLOWED_EXTENSIONS = new Set([
  ".txt",
  ".md",
  ".json",
  ".csv",
  ".tsv",
  ".yaml",
  ".yml",
  ".log",
]);

const FORBIDDEN_SEGMENTS = new Set(["node_modules", ".git", ".env"]);

export function getAutopilotBaseRoot(): string {
  return path.resolve(process.cwd(), ".nexus-autopilot");
}

function sanitizeIdSegment(id: string): string {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) {
    throw new AppError("VALIDATION_ERROR", "Invalid scope identifier.", 400);
  }
  return id;
}

export function getUserAutopilotRoot(workspaceId: string, userId: string): string {
  const base = getAutopilotBaseRoot();
  const safeWs = sanitizeIdSegment(workspaceId);
  const safeUser = sanitizeIdSegment(userId);
  return path.resolve(base, safeWs, safeUser);
}

/**
 * Validates and resolves a relative path strictly inside the user's scoped Autopilot root.
 * Blocks null bytes, absolute paths, drive letters, `..` traversal, forbidden dotfiles,
 * and symlinks escaping the root.
 */
export function resolveSafeRelativePath(rootDir: string, relativeInput: string): string {
  const raw = relativeInput.trim();
  if (!raw || raw === ".") return rootDir;
  if (raw.includes("\0")) {
    throw new AppError("FORBIDDEN", "Null bytes are forbidden in file paths.", 403);
  }
  if (
    path.isAbsolute(raw) ||
    /^[a-zA-Z]:/.test(raw) ||
    raw.startsWith("\\") ||
    raw.startsWith("/")
  ) {
    throw new AppError("FORBIDDEN", "Absolute paths are outside Autopilot scope.", 403);
  }

  const normalized = raw.replaceAll("\\", "/");
  const segments = normalized.split("/").filter(Boolean);
  for (const seg of segments) {
    if (seg === ".." || seg === ".") {
      throw new AppError(
        "FORBIDDEN",
        "Path traversal ('..') is blocked outside Autopilot scope.",
        403,
      );
    }
    if (FORBIDDEN_SEGMENTS.has(seg.toLowerCase()) || seg.toLowerCase().startsWith(".env")) {
      throw new AppError("FORBIDDEN", `Access to "${seg}" is denied.`, 403);
    }
  }

  const resolved = path.resolve(rootDir, ...segments);
  const rel = path.relative(rootDir, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new AppError("FORBIDDEN", "Resolved path escapes Autopilot root.", 403);
  }
  return resolved;
}

export function assertAllowedTextFileExtension(filePath: string): void {
  const ext = path.extname(filePath).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Unsupported file extension "${ext || "(none)"}". Allowed: ${[...ALLOWED_EXTENSIONS].join(", ")}.`,
      400,
    );
  }
}

/**
 * Ensures an existing path (or its parent directory) is not a symlink escaping `rootDir`.
 */
export async function assertNoEscapingSymlink(rootDir: string, targetPath: string): Promise<void> {
  const canonicalRoot = await realpath(rootDir).catch(() => rootDir);
  try {
    const st = await lstat(targetPath);
    if (st.isSymbolicLink()) {
      throw new AppError("FORBIDDEN", "Symlinks are blocked inside Autopilot file scope.", 403);
    }
    const realTarget = await realpath(targetPath);
    const rel = path.relative(canonicalRoot, realTarget);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      throw new AppError("FORBIDDEN", "Target resolves outside Autopilot root.", 403);
    }
  } catch (err) {
    if ((err as { code?: string })?.code === "ENOENT") return;
    throw err;
  }
}
