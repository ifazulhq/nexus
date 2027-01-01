import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { AppError } from "@/lib/api/response";
import {
  detectPromptInjectionSignals,
  wrapUntrustedData,
} from "@/domains/agent-execution/prompt-guard";
import {
  assertAllowedTextFileExtension,
  assertNoEscapingSymlink,
  getUserAutopilotRoot,
  resolveSafeRelativePath,
} from "./file-scope";

const MAX_FILE_BYTES = 256 * 1024; // 256 KB scoped text limit

async function ensureUserRoot(workspaceId: string, userId: string): Promise<string> {
  const root = getUserAutopilotRoot(workspaceId, userId);
  await mkdir(root, { recursive: true });
  return root;
}

export async function listScopedFiles(
  workspaceId: string,
  userId: string,
  relativeDir = ".",
): Promise<{
  entries: Array<{ path: string; kind: "file" | "dir"; sizeBytes: number }>;
  rootNote: string;
}> {
  const root = await ensureUserRoot(workspaceId, userId);
  const target = resolveSafeRelativePath(root, relativeDir);
  await assertNoEscapingSymlink(root, target);

  const items = await readdir(target, { withFileTypes: true }).catch((err) => {
    if ((err as { code?: string }).code === "ENOENT") return [];
    throw err;
  });

  const entries: Array<{ path: string; kind: "file" | "dir"; sizeBytes: number }> = [];
  for (const item of items.slice(0, 100)) {
    if (item.isSymbolicLink()) continue; // never follow symlinks
    const full = path.join(target, item.name);
    const rel = path.relative(root, full).replaceAll("\\", "/");
    if (item.isDirectory()) {
      entries.push({ path: rel, kind: "dir", sizeBytes: 0 });
    } else if (item.isFile()) {
      const st = await stat(full);
      entries.push({ path: rel, kind: "file", sizeBytes: st.size });
    }
  }

  return {
    entries,
    rootNote: "Scoped strictly to your private .nexus-autopilot sandbox directory.",
  };
}

export async function createScopedFolder(
  workspaceId: string,
  userId: string,
  relativePath: string,
) {
  const root = await ensureUserRoot(workspaceId, userId);
  const target = resolveSafeRelativePath(root, relativePath);
  if (target === root) throw new AppError("VALIDATION_ERROR", "Folder name is required.", 400);
  await mkdir(target, { recursive: true });
  return {
    created: path.relative(root, target).replaceAll("\\", "/"),
    verified: true,
  };
}

export async function writeScopedFile(
  workspaceId: string,
  userId: string,
  relativePath: string,
  content: string,
  allowOverwrite = false,
) {
  const root = await ensureUserRoot(workspaceId, userId);
  const target = resolveSafeRelativePath(root, relativePath);
  assertAllowedTextFileExtension(target);
  if (Buffer.byteLength(content, "utf8") > MAX_FILE_BYTES) {
    throw new AppError("VALIDATION_ERROR", `File exceeds ${MAX_FILE_BYTES} bytes limit.`, 400);
  }
  await assertNoEscapingSymlink(root, target);
  if (!allowOverwrite) {
    const exists = await stat(target)
      .then(() => true)
      .catch(() => false);
    if (exists) {
      throw new AppError(
        "CONFLICT",
        "File already exists; overwrite requires explicit approval.",
        409,
      );
    }
  }
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content, "utf8");
  const st = await stat(target);
  const rel = path.relative(root, target).replaceAll("\\", "/");
  return {
    path: rel,
    sizeBytes: st.size,
    verified: true,
  };
}

export async function readScopedFile(workspaceId: string, userId: string, relativePath: string) {
  const root = await ensureUserRoot(workspaceId, userId);
  const target = resolveSafeRelativePath(root, relativePath);
  assertAllowedTextFileExtension(target);
  await assertNoEscapingSymlink(root, target);
  const st = await stat(target).catch(() => null);
  if (!st || !st.isFile()) throw new AppError("NOT_FOUND", "Scoped file not found.", 404);
  if (st.size > MAX_FILE_BYTES) {
    throw new AppError("VALIDATION_ERROR", "File too large to read inline.", 400);
  }
  const raw = await readFile(target, "utf8");
  const injectionSignals = detectPromptInjectionSignals(raw);
  return {
    path: path.relative(root, target).replaceAll("\\", "/"),
    sizeBytes: st.size,
    contentWrapped: wrapUntrustedData(raw.slice(0, 4000)),
    injectionSignals,
  };
}

export async function moveScopedFile(
  workspaceId: string,
  userId: string,
  fromRel: string,
  toRel: string,
) {
  const root = await ensureUserRoot(workspaceId, userId);
  const fromPath = resolveSafeRelativePath(root, fromRel);
  const toPath = resolveSafeRelativePath(root, toRel);
  assertAllowedTextFileExtension(fromPath);
  assertAllowedTextFileExtension(toPath);
  await assertNoEscapingSymlink(root, fromPath);
  await assertNoEscapingSymlink(root, toPath);
  const destExists = await stat(toPath)
    .then(() => true)
    .catch(() => false);
  if (destExists) {
    throw new AppError(
      "CONFLICT",
      "Destination file already exists; refusing silent overwrite.",
      409,
    );
  }
  await mkdir(path.dirname(toPath), { recursive: true });
  await rename(fromPath, toPath);
  return {
    from: path.relative(root, fromPath).replaceAll("\\", "/"),
    to: path.relative(root, toPath).replaceAll("\\", "/"),
    verified: true,
  };
}

export async function copyScopedFile(
  workspaceId: string,
  userId: string,
  fromRel: string,
  toRel: string,
) {
  const root = await ensureUserRoot(workspaceId, userId);
  const fromPath = resolveSafeRelativePath(root, fromRel);
  const toPath = resolveSafeRelativePath(root, toRel);
  assertAllowedTextFileExtension(fromPath);
  assertAllowedTextFileExtension(toPath);
  await assertNoEscapingSymlink(root, fromPath);
  const destExists = await stat(toPath)
    .then(() => true)
    .catch(() => false);
  if (destExists) {
    throw new AppError(
      "CONFLICT",
      "Destination file already exists; refusing silent overwrite.",
      409,
    );
  }
  await mkdir(path.dirname(toPath), { recursive: true });
  await copyFile(fromPath, toPath);
  return {
    from: path.relative(root, fromPath).replaceAll("\\", "/"),
    to: path.relative(root, toPath).replaceAll("\\", "/"),
    verified: true,
  };
}

export async function deleteScopedFile(workspaceId: string, userId: string, relativePath: string) {
  const root = await ensureUserRoot(workspaceId, userId);
  const target = resolveSafeRelativePath(root, relativePath);
  if (target === root) {
    throw new AppError("FORBIDDEN", "Cannot delete Autopilot sandbox root.", 403);
  }
  await assertNoEscapingSymlink(root, target);
  await rm(target, { recursive: false, force: false });
  return {
    deleted: path.relative(root, target).replaceAll("\\", "/"),
    verified: true,
  };
}

/**
 * Identifies duplicate files by SHA-256 content hash inside the sandbox.
 * NEVER deletes duplicates automatically.
 */
export async function findScopedDuplicates(workspaceId: string, userId: string) {
  const root = await ensureUserRoot(workspaceId, userId);
  const byHash = new Map<string, string[]>();

  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > 4) return;
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full, depth + 1);
      } else if (entry.isFile()) {
        const buf = await readFile(full);
        const hash = createHash("sha256").update(buf).digest("hex");
        const rel = path.relative(root, full).replaceAll("\\", "/");
        const list = byHash.get(hash) ?? [];
        list.push(rel);
        byHash.set(hash, list);
      }
    }
  }

  await walk(root, 0);
  const groups = [...byHash.entries()]
    .filter(([, files]) => files.length > 1)
    .map(([sha256, files]) => ({ sha256: sha256.slice(0, 16), files }));

  return {
    duplicateGroups: groups,
    autoDeleted: false,
    note: "Likely duplicates reported for user review only — zero files were deleted automatically.",
  };
}
