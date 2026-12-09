import { describe, expect, it } from "vitest";
import {
  createLogger,
  createStructuredLogEntry,
  redactLogValue,
  redactSensitiveString,
  serializeErrorForLog,
} from "@/lib/observability/logger";

describe("Structured JSON Logger & Automatic PII/Secret Redaction", () => {
  it("redacts sensitive keys recursively across nested metadata objects", () => {
    const redacted = redactLogValue({
      actorId: "11111111-1111-4111-8111-111111111101",
      handoverCode: "PR-A1B2C3",
      email: "kitchen@aryadutamenteng.example.id",
      phone: "+6281234567890",
      authorization: "Bearer super-secret-jwt-token",
      apiKey: "AIzaSyDummyKeyValue1234567890123456",
      nested: {
        cronSecret: "my-cron-secret-value",
        clientIp: "203.0.113.42",
        pickup_address: "Jl. Menteng Raya No. 12, Jakarta",
        safeCount: 42,
      },
    }) as Record<string, unknown>;

    expect(redacted.actorId).toBe("11111111-1111-4111-8111-111111111101");
    expect(redacted.handoverCode).toBe("PR-A1B2C3");
    expect(redacted.email).toBe("[REDACTED]");
    expect(redacted.phone).toBe("[REDACTED]");
    expect(redacted.authorization).toBe("[REDACTED]");
    expect(redacted.apiKey).toBe("[REDACTED]");

    const nested = redacted.nested as Record<string, unknown>;
    expect(nested.cronSecret).toBe("[REDACTED]");
    expect(nested.clientIp).toBe("[REDACTED]");
    expect(nested.pickup_address).toBe("[REDACTED]");
    expect(nested.safeCount).toBe(42);
  });

  it("redacts inline emails, Indonesian phone numbers, Bearer tokens, JWTs, and API keys from strings", () => {
    const raw =
      "Failed for user admin@panganrescue.id phone +62815-1122-3344 alt 081234567890 with Bearer abcdef123456 and jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3OCJ9.signature123456 key sb_secret_testValue123456";
    const clean = redactSensitiveString(raw);

    expect(clean).not.toContain("admin@panganrescue.id");
    expect(clean).not.toContain("62815");
    expect(clean).not.toContain("081234567890");
    expect(clean).not.toContain("abcdef123456");
    expect(clean).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(clean).not.toContain("sb_secret_testValue123456");

    expect(clean).toContain("[REDACTED_EMAIL]");
    expect(clean).toContain("[REDACTED_PHONE]");
    expect(clean).toContain("Bearer [REDACTED_TOKEN]");
    expect(clean).toContain("[REDACTED_JWT]");
    expect(clean).toContain("[REDACTED_SECRET]");
  });

  it("preserves safe operational IDs, UUIDs, handover codes, and coordinates", () => {
    const safeMessage =
      "Claim 22222222-2222-4222-8222-222222222201 code PR-X9Y8Z7 completed in 18.4 ms at -6.1823, 106.8342";
    expect(redactSensitiveString(safeMessage)).toBe(safeMessage);
  });

  it("handles circular references and serializes Errors without leaking stack traces or PII", () => {
    const circular: Record<string, unknown> = { status: "active" };
    circular.self = circular;

    const safeObj = redactLogValue(circular) as Record<string, unknown>;
    expect(safeObj.status).toBe("active");
    expect(safeObj.self).toBe("[CIRCULAR]");

    const err = new Error("Upstream failed for donor@hotel.id with token Bearer secret987654");
    const serialized = serializeErrorForLog(err);
    expect(serialized.name).toBe("Error");
    expect(serialized.message).not.toContain("donor@hotel.id");
    expect(serialized.message).not.toContain("secret987654");
    expect("stack" in serialized).toBe(false);
  });

  it("emits parseable single-line structured JSON entries through the logger", () => {
    const lines: Array<{ level: string; line: string }> = [];
    const testLogger = createLogger((level, line) => {
      lines.push({ level, line });
    });

    const entry = testLogger.error({
      route: "/api/claims",
      event: "claim_create_error",
      durationMs: 24.567,
      metadata: {
        listingId: "aaaa1111-1111-4111-8111-111111111101",
        email: "hidden@example.id",
      },
      error: new Error("DB error for 081299887766"),
    });

    expect(entry.level).toBe("error");
    expect(lines).toHaveLength(1);
    expect(lines[0]?.level).toBe("error");
    const parsed = JSON.parse(lines[0]!.line) as typeof entry;
    expect(parsed.service).toBe("panganrescue");
    expect(parsed.route).toBe("/api/claims");
    expect(parsed.durationMs).toBe(24.57);
    expect(parsed.metadata?.email).toBe("[REDACTED]");
    expect(parsed.error?.message).not.toContain("081299887766");

    const manual = createStructuredLogEntry("info", {
      route: "/api/health",
      event: "probe",
    });
    expect(manual.level).toBe("info");
    expect(manual.service).toBe("panganrescue");
  });
});
