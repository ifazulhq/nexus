import { z } from "zod";

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),

  // Database (Phase A1+)
  DATABASE_URL: z.string().optional().default(""),

  // Auth (Phase A2+)
  AUTH_SECRET: z.string().optional().default(""),
  AUTH_URL: z.string().optional().default(""),
  GOOGLE_AUTH_CLIENT_ID: z.string().optional().default(""),
  GOOGLE_AUTH_CLIENT_SECRET: z.string().optional().default(""),
  MICROSOFT_AUTH_CLIENT_ID: z.string().optional().default(""),
  MICROSOFT_AUTH_CLIENT_SECRET: z.string().optional().default(""),

  // Storage (Phase B2+)
  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  STORAGE_LOCAL_ROOT: z.string().default("./.nexus-storage"),
  STORAGE_SIGNING_SECRET: z.string().optional().default(""),
  S3_ENDPOINT: z.string().optional().default(""),
  S3_REGION: z.string().optional().default(""),
  S3_BUCKET: z.string().optional().default(""),
  S3_ACCESS_KEY_ID: z.string().optional().default(""),
  S3_SECRET_ACCESS_KEY: z.string().optional().default(""),

  // AI Providers (Phase B4+)
  AI_DEFAULT_PROVIDER: z.enum(["", "gemini", "openai"]).optional().default(""),
  GEMINI_API_KEY: z.string().optional().default(""),
  GEMINI_CHAT_MODEL: z.string().default("gemini-3.5-flash-lite"),
  GEMINI_EMBEDDING_MODEL: z.string().default("gemini-embedding-001"),
  OPENAI_API_KEY: z.string().optional().default(""),
  OPENAI_CHAT_MODEL: z.string().default("gpt-4o-mini"),
  OPENAI_EMBEDDING_MODEL: z.string().default("text-embedding-3-small"),

  // Worker / Queue (Phase C2+)
  REDIS_URL: z.string().optional().default(""),

  // Encryption (Phase C3+)
  ENCRYPTION_KEY: z.string().optional().default(""),
  GOOGLE_INTEGRATION_CLIENT_ID: z.string().optional().default(""),
  GOOGLE_INTEGRATION_CLIENT_SECRET: z.string().optional().default(""),
  MICROSOFT_INTEGRATION_CLIENT_ID: z.string().optional().default(""),
  MICROSOFT_INTEGRATION_CLIENT_SECRET: z.string().optional().default(""),

  // Email / Notifications (Optional)
  EMAIL_PROVIDER: z.string().optional().default(""),
  RESEND_API_KEY: z.string().optional().default(""),
  SMTP_HOST: z.string().optional().default(""),

  // Observability (Optional)
  SENTRY_DSN: z.string().optional().default(""),

  // Billing & Ops Admin (Phase D6, optional)
  STRIPE_SECRET_KEY: z.string().optional().default(""),
  STRIPE_WEBHOOK_SECRET: z.string().optional().default(""),
  STRIPE_PRO_PRICE_ID: z.string().optional().default(""),
  OPS_ADMIN_EMAILS: z.string().optional().default(""),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * Parses and validates server environment variables.
 * Throws a safe, redacted error message listing only variable names (never values).
 */
export function parseServerEnv(raw: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse(raw);
  if (!result.success) {
    const invalidKeys = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
    throw new Error(`Invalid server environment configuration for: ${invalidKeys.join(", ")}`);
  }
  return result.data;
}

export function getServerEnv(): ServerEnv {
  return parseServerEnv(process.env);
}

export function isNonPlaceholderSecret(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  return trimmed.length > 0 && !trimmed.startsWith("replace-with-");
}

export function getFeatureAvailability(env: ServerEnv = getServerEnv()) {
  return {
    databaseConfigured: env.DATABASE_URL.trim().length > 0,
    authConfigured: isNonPlaceholderSecret(env.AUTH_SECRET),
    oauthProviders: {
      google:
        isNonPlaceholderSecret(env.GOOGLE_AUTH_CLIENT_ID) &&
        isNonPlaceholderSecret(env.GOOGLE_AUTH_CLIENT_SECRET),
      microsoft:
        isNonPlaceholderSecret(env.MICROSOFT_AUTH_CLIENT_ID) &&
        isNonPlaceholderSecret(env.MICROSOFT_AUTH_CLIENT_SECRET),
    },
    aiConfigured: {
      gemini: isNonPlaceholderSecret(env.GEMINI_API_KEY),
      openai: isNonPlaceholderSecret(env.OPENAI_API_KEY),
    },
    storageDriver: env.STORAGE_DRIVER,
    redisConfigured: env.REDIS_URL.trim().length > 0,
    emailConfigured: isNonPlaceholderSecret(env.RESEND_API_KEY) || env.SMTP_HOST.trim().length > 0,
    encryptionConfigured: isNonPlaceholderSecret(env.ENCRYPTION_KEY),
    integrationsConfigured: {
      google:
        isNonPlaceholderSecret(env.GOOGLE_INTEGRATION_CLIENT_ID) &&
        isNonPlaceholderSecret(env.GOOGLE_INTEGRATION_CLIENT_SECRET),
      microsoft:
        isNonPlaceholderSecret(env.MICROSOFT_INTEGRATION_CLIENT_ID) &&
        isNonPlaceholderSecret(env.MICROSOFT_INTEGRATION_CLIENT_SECRET),
    },
    stripeConfigured: isNonPlaceholderSecret(env.STRIPE_SECRET_KEY),
    stripeWebhookConfigured: isNonPlaceholderSecret(env.STRIPE_WEBHOOK_SECRET),
    opsAdminConfigured: env.OPS_ADMIN_EMAILS.trim().length > 0,
  };
}
