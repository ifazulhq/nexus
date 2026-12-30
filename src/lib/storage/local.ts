import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { AppError } from "@/lib/api/response";
import type { StorageAdapter, StoragePutInput } from "./types";

const SAFE_KEY_RE = /^[a-zA-Z0-9][a-zA-Z0-9/_-]{0,199}\.bin$/;

export function assertSafeStorageKey(key: string): string {
  if (!key || key.includes("..") || key.includes("\\") || key.includes("\0")) {
    throw new AppError("VALIDATION_ERROR", "Invalid storage key.", 400);
  }
  if (path.isAbsolute(key) || !SAFE_KEY_RE.test(key)) {
    throw new AppError("VALIDATION_ERROR", "Unsafe storage key format.", 400);
  }
  return key;
}

export class LocalPrivateStorageAdapter implements StorageAdapter {
  public readonly driver = "local" as const;
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
    const publicDir = path.resolve(process.cwd(), "public");
    if (this.rootDir === publicDir || this.rootDir.startsWith(publicDir + path.sep)) {
      throw new Error("STORAGE_LOCAL_ROOT must reside outside public/.");
    }
  }

  private resolveTarget(key: string): string {
    const safeKey = assertSafeStorageKey(key);
    const target = path.resolve(this.rootDir, safeKey);
    if (!target.startsWith(this.rootDir + path.sep)) {
      throw new AppError("FORBIDDEN", "Storage path traversal blocked.", 403);
    }
    return target;
  }

  async put(input: StoragePutInput): Promise<void> {
    const target = this.resolveTarget(input.key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, input.body, { flag: "w" });
  }

  async get(key: string): Promise<Buffer> {
    const target = this.resolveTarget(key);
    try {
      return await readFile(target);
    } catch {
      throw new AppError("NOT_FOUND", "Stored file bytes not found.", 404);
    }
  }

  async delete(key: string): Promise<void> {
    const target = this.resolveTarget(key);
    await rm(target, { force: true });
  }
}
