export type LogLevel = "info" | "warn" | "error";

export interface StructuredLogInput {
  route: string;
  event: string;
  requestId?: string;
  durationMs?: number;
  metadata?: Record<string, unknown>;
  error?: unknown;
}

export interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  service: "panganrescue";
  route: string;
  event: string;
  requestId?: string;
  durationMs?: number;
  metadata?: Record<string, unknown>;
  error?: {
    name: string;
    message: string;
    code?: string;
  };
}

export type LogWriter = (level: LogLevel, line: string) => void;

const REDACTED_VALUE = "[REDACTED]";
const MAX_REDACTION_DEPTH = 6;

const SENSITIVE_KEY_PATTERN =
  /password|passwd|secret|token|apikey|api_key|authorization|cookie|credential|private_key|service_role|jwt|session|email|e_mail|phone|mobile|whatsapp|client_ip|clientip|ip_address|ipaddress|x-forwarded-for|x-real-ip|^ip$|street_address|pickup_address/i;

const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._~+/=-]{6,}\b/gi;
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const KNOWN_SECRET_PATTERN =
  /\b(?:sb_secret_[A-Za-z0-9_-]+|sbp_[A-Za-z0-9_-]+|AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|whsec_[A-Za-z0-9_-]+)\b/g;
const EMAIL_PATTERN = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const ID_PHONE_PATTERN = /(?:\+62|(?<!\d)62|(?<!\d)0)[\s-]?8\d(?:[\s-]?\d){6,11}\b/g;
const INTL_PHONE_PATTERN = /(?<!\w)\+[1-9]\d{1,2}[\s-]?\d{3,4}[\s-]?\d{3,6}\b/g;

/**
 * Redacts tokens, API keys, JWTs, email addresses, and phone numbers embedded
 * inside arbitrary log strings while preserving non-PII IDs and handover codes.
 */
export function redactSensitiveString(input: string): string {
  return input
    .replace(BEARER_PATTERN, "Bearer [REDACTED_TOKEN]")
    .replace(JWT_PATTERN, "[REDACTED_JWT]")
    .replace(KNOWN_SECRET_PATTERN, "[REDACTED_SECRET]")
    .replace(EMAIL_PATTERN, "[REDACTED_EMAIL]")
    .replace(ID_PHONE_PATTERN, "[REDACTED_PHONE]")
    .replace(INTL_PHONE_PATTERN, "[REDACTED_PHONE]");
}

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_PATTERN.test(key.trim());
}

/**
 * Recursively sanitizes structured metadata values for safe server JSON logs.
 * Handles circular object references and caps traversal depth.
 */
export function redactLogValue(
  value: unknown,
  depth = 0,
  seen: WeakSet<object> = new WeakSet<object>(),
): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === "string") {
    return redactSensitiveString(value);
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }

  if (typeof value === "bigint") {
    return value.toString();
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (value instanceof Error) {
    return serializeErrorForLog(value);
  }

  if (depth >= MAX_REDACTION_DEPTH) {
    return "[TRUNCATED]";
  }

  if (typeof value === "object") {
    if (seen.has(value)) {
      return "[CIRCULAR]";
    }
    seen.add(value);

    if (Array.isArray(value)) {
      return value.slice(0, 50).map((item) => redactLogValue(item, depth + 1, seen));
    }

    const sanitized: Record<string, unknown> = {};
    for (const [key, entryValue] of Object.entries(value as Record<string, unknown>)) {
      if (isSensitiveKey(key)) {
        sanitized[key] = REDACTED_VALUE;
      } else {
        sanitized[key] = redactLogValue(entryValue, depth + 1, seen);
      }
    }
    return sanitized;
  }

  return String(value);
}

/**
 * Serializes an unknown error into a safe, redacted log object without raw stack traces.
 */
export function serializeErrorForLog(error: unknown): {
  name: string;
  message: string;
  code?: string;
} {
  if (error instanceof Error) {
    const codeCandidate = (error as { code?: unknown }).code;
    return {
      name: error.name || "Error",
      message: redactSensitiveString(error.message || "Unexpected error"),
      ...(typeof codeCandidate === "string" && codeCandidate.trim().length > 0
        ? { code: codeCandidate.trim() }
        : {}),
    };
  }

  if (typeof error === "string") {
    return {
      name: "Error",
      message: redactSensitiveString(error),
    };
  }

  return {
    name: "UnknownError",
    message: "Non-Error exception thrown",
  };
}

export function createStructuredLogEntry(
  level: LogLevel,
  input: StructuredLogInput,
  now: Date = new Date(),
): StructuredLogEntry {
  const entry: StructuredLogEntry = {
    timestamp: now.toISOString(),
    level,
    service: "panganrescue",
    route: input.route,
    event: input.event,
  };

  if (input.requestId) {
    entry.requestId = input.requestId;
  }

  if (typeof input.durationMs === "number" && Number.isFinite(input.durationMs)) {
    entry.durationMs = Math.round(input.durationMs * 100) / 100;
  }

  if (input.metadata && Object.keys(input.metadata).length > 0) {
    entry.metadata = redactLogValue(input.metadata) as Record<string, unknown>;
  }

  if (input.error !== undefined) {
    entry.error = serializeErrorForLog(input.error);
  }

  return entry;
}

const defaultWriter: LogWriter = (level, line) => {
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.info(line);
  }
};

export function createLogger(writer: LogWriter = defaultWriter) {
  function emit(level: LogLevel, input: StructuredLogInput): StructuredLogEntry {
    const entry = createStructuredLogEntry(level, input);
    writer(level, JSON.stringify(entry));
    return entry;
  }

  return {
    info: (input: StructuredLogInput) => emit("info", input),
    warn: (input: StructuredLogInput) => emit("warn", input),
    error: (input: StructuredLogInput) => emit("error", input),
  };
}

export const logger = createLogger();
