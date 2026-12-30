export type StorageDriverName = "local" | "s3";

export interface StoragePutInput {
  key: string;
  body: Buffer;
  contentType: string;
}

export interface StorageAdapter {
  readonly driver: StorageDriverName;
  put(input: StoragePutInput): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}
