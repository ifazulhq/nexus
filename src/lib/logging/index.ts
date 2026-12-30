export type LogLevel = "debug" | "info" | "warn" | "error";

const LOG_LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SENSITIVE_KEY_PATTERN =
  /(password|passwd|secret|token|apikey|api_key|authorization|cookie|credential|dsn|privatekey|private_key|database_url|redis_url|connectionstring)/i;

const BEARER_PATTERN = /Bearer\s+[A-Za-z0-9._\-+/=]+/gi;

const MAX_DEPTH = 6;

export function redactString(input: string): string {
  return input.replace(BEARER_PATTERN, "Bearer [REDACTED]");
}

/**
 * Recursively redacts sensitive keys and bearer tokens before log serialization.
 */
export function redactLogData(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) {
    return "[MAX_DEPTH]";
  }
  if (typeof value === "string") {
    return redactString(value);
  }
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(value.message),
    };
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactLogData(item, depth + 1));
  }

  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      output[key] = "[REDACTED]";
    } else {
      output[key] = redactLogData(entry, depth + 1);
    }
  }
  return output;
}

function getConfiguredLevel(): LogLevel {
  const raw = process.env.LOG_LEVEL;
  if (raw === "debug" || raw === "info" || raw === "warn" || raw === "error") {
    return raw;
  }
  return "info";
}

function writeLog(level: LogLevel, message: string, context?: Record<string, unknown>): void {
  const threshold = LOG_LEVEL_WEIGHT[getConfiguredLevel()];
  if (LOG_LEVEL_WEIGHT[level] < threshold) {
    return;
  }

  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message: redactString(message),
    ...(context ? (redactLogData(context) as Record<string, unknown>) : {}),
  };

  const line = JSON.stringify(entry);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    process.stdout.write(`${line}\n`);
  }
}

export const logger = {
  debug: (message: string, context?: Record<string, unknown>) =>
    writeLog("debug", message, context),
  info: (message: string, context?: Record<string, unknown>) => writeLog("info", message, context),
  warn: (message: string, context?: Record<string, unknown>) => writeLog("warn", message, context),
  error: (message: string, context?: Record<string, unknown>) =>
    writeLog("error", message, context),
};
