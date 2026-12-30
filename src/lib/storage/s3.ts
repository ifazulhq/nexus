import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { AppError } from "@/lib/api/response";
import { assertSafeStorageKey } from "./local";
import type { StorageAdapter, StoragePutInput } from "./types";

export interface S3StorageConfig {
  endpoint?: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export class S3StorageAdapter implements StorageAdapter {
  public readonly driver = "s3" as const;
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(config: S3StorageConfig) {
    if (!config.bucket || !config.region || !config.accessKeyId || !config.secretAccessKey) {
      throw new AppError(
        "INTERNAL_ERROR",
        "S3 storage driver is not configured (missing S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, or S3_SECRET_ACCESS_KEY).",
        503,
      );
    }
    this.bucket = config.bucket;
    this.client = new S3Client({
      region: config.region,
      ...(config.endpoint ? { endpoint: config.endpoint, forcePathStyle: true } : {}),
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  async put(input: StoragePutInput): Promise<void> {
    const key = assertSafeStorageKey(input.key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: input.body,
        ContentType: input.contentType,
      }),
    );
  }

  async get(key: string): Promise<Buffer> {
    const safeKey = assertSafeStorageKey(key);
    const out = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: safeKey }),
    );
    if (!out.Body) {
      throw new AppError("NOT_FOUND", "Stored object body is empty.", 404);
    }
    const bytes = await out.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  async delete(key: string): Promise<void> {
    const safeKey = assertSafeStorageKey(key);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: safeKey }));
  }
}
