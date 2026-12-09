import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "@/lib/zod";

const bearerHeaderSchema = z
  .string()
  .trim()
  .regex(/^Bearer\s+\S+$/, "Authorization header must use Bearer token scheme.");

function sha256Digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * Constant-time verification for `Authorization: Bearer ${process.env.CRON_SECRET}`.
 * Fails closed whenever `CRON_SECRET` is missing, empty, or does not match exactly.
 */
export function verifyCronAuthorization(
  authorizationHeader: string | null | undefined,
  cronSecret: string | undefined = process.env.CRON_SECRET,
): boolean {
  const trimmedSecret = cronSecret?.trim();
  if (!trimmedSecret || trimmedSecret.length === 0) {
    return false;
  }

  if (!authorizationHeader) {
    return false;
  }

  const parsedHeader = bearerHeaderSchema.safeParse(authorizationHeader);
  if (!parsedHeader.success) {
    return false;
  }

  const providedToken = parsedHeader.data.slice("Bearer ".length).trim();
  if (providedToken.length === 0) {
    return false;
  }

  const providedHash = sha256Digest(providedToken);
  const expectedHash = sha256Digest(trimmedSecret);
  return timingSafeEqual(providedHash, expectedHash);
}
