import { getServerEnv } from "@/lib/env";
import { LocalPrivateStorageAdapter } from "./local";
import { S3StorageAdapter } from "./s3";
import type { StorageAdapter } from "./types";

let cachedAdapter: StorageAdapter | null = null;

export function getStorageAdapter(): StorageAdapter {
  if (cachedAdapter) return cachedAdapter;
  const env = getServerEnv();
  if (env.STORAGE_DRIVER === "s3") {
    cachedAdapter = new S3StorageAdapter({
      endpoint: env.S3_ENDPOINT || undefined,
      region: env.S3_REGION,
      bucket: env.S3_BUCKET,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    });
  } else {
    cachedAdapter = new LocalPrivateStorageAdapter(env.STORAGE_LOCAL_ROOT);
  }
  return cachedAdapter;
}

export function getStorageAdapterForDriver(driver: string): StorageAdapter {
  const env = getServerEnv();
  if (driver === "s3") {
    return new S3StorageAdapter({
      endpoint: env.S3_ENDPOINT || undefined,
      region: env.S3_REGION,
      bucket: env.S3_BUCKET,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    });
  }
  return new LocalPrivateStorageAdapter(env.STORAGE_LOCAL_ROOT);
}
