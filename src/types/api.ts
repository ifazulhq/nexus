export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "SERVICE_UNAVAILABLE"
  | "INTERNAL_ERROR";

export interface ApiMeta {
  requestId: string;
}

export interface ApiPaginationMeta extends ApiMeta {
  nextCursor: string | null;
  hasMore: boolean;
}

export interface ApiSuccessResponse<T> {
  data: T;
  meta: ApiMeta;
}

export interface ApiPaginatedResponse<T> {
  data: T[];
  meta: ApiPaginationMeta;
}

export interface ApiErrorBody {
  code: ApiErrorCode;
  message: string;
  details?: Record<string, unknown>;
  requestId: string;
}

export interface ApiErrorResponse {
  error: ApiErrorBody;
}

export type HealthCheckStatus = "healthy" | "unconfigured" | "unreachable";

export interface SystemHealthPayload {
  status: "ok" | "degraded";
  service: "nexus-web";
  version: string;
  timestamp: string;
  checks: {
    database: {
      status: HealthCheckStatus;
      latencyMs?: number;
    };
  };
  capabilities: {
    databaseConfigured: boolean;
    authConfigured: boolean;
    oauthProviders: {
      google: boolean;
      microsoft: boolean;
    };
    aiConfigured: {
      gemini: boolean;
      openai: boolean;
    };
    storageDriver: "local" | "s3";
    redisConfigured: boolean;
    emailConfigured: boolean;
  };
}
