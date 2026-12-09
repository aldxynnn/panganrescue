import { z } from "@/lib/zod";
import type { AuditEntityType, AuditLogRow } from "@/types/database";

export const AUDIT_ACTION_TYPES = [
  "listing.created",
  "claim.created",
  "claim.courier_assigned",
  "claim.picked_up",
  "claim.delivered",
  "claim.delivered_pod_verified",
  "claim.cancelled",
  "claim.status_updated",
  "profile.verification_updated",
  "system.demo_reseed",
] as const;

export type AuditActionType = (typeof AUDIT_ACTION_TYPES)[number];

export const AUDIT_ENTITY_TYPES: readonly AuditEntityType[] = [
  "surplus_listing",
  "claim",
  "profile",
  "corridor_demo",
  "system",
] as const;

export const adminAuditLogsQuerySchema = z.object({
  action: z.enum(AUDIT_ACTION_TYPES).optional(),
  entityType: z.enum(["surplus_listing", "claim", "profile", "corridor_demo", "system"]).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(50).optional().default(15),
});

export type AdminAuditLogsQueryInput = z.infer<typeof adminAuditLogsQuerySchema>;

export interface AuditLogPagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasPrev: boolean;
  hasNext: boolean;
}

export interface PaginatedAuditLogsResult {
  logs: AuditLogRow[];
  pagination: AuditLogPagination;
}

function getStringField(metadata: Record<string, unknown>, key: string): string | null {
  const val = metadata[key];
  return typeof val === "string" && val.trim().length > 0 ? val.trim() : null;
}

function getNumberField(metadata: Record<string, unknown>, key: string): number | null {
  const val = metadata[key];
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

function getBooleanField(metadata: Record<string, unknown>, key: string): boolean | null {
  const val = metadata[key];
  return typeof val === "boolean" ? val : null;
}

export function extractAuditHandoverCode(row: AuditLogRow): string | null {
  return getStringField(row.metadata, "handover_code");
}

export function extractAuditEntityRef(row: AuditLogRow): string | null {
  const code = extractAuditHandoverCode(row);
  if (code) {
    return code;
  }
  if (row.entity_id) {
    return row.entity_id.slice(0, 8);
  }
  return null;
}

/**
 * Pure filter helper matching audit action, entity type, and search terms
 * across handover codes (PR-XXXXXX), entity UUIDs, linked listing IDs, actions, and roles.
 */
export function filterAuditLogs(
  logs: readonly AuditLogRow[],
  filters: {
    action?: string;
    entityType?: string;
    search?: string;
  },
): AuditLogRow[] {
  const normalizedAction = filters.action?.trim();
  const normalizedEntity = filters.entityType?.trim();
  const normalizedSearch = filters.search?.trim().toLowerCase() ?? "";

  return logs.filter((row) => {
    if (normalizedAction && normalizedAction !== "all" && row.action !== normalizedAction) {
      return false;
    }

    if (normalizedEntity && normalizedEntity !== "all" && row.entity_type !== normalizedEntity) {
      return false;
    }

    if (!normalizedSearch) {
      return true;
    }

    const handoverCode = (getStringField(row.metadata, "handover_code") ?? "").toLowerCase();
    const listingId = (getStringField(row.metadata, "listing_id") ?? "").toLowerCase();
    const entityId = (row.entity_id ?? "").toLowerCase();
    const action = row.action.toLowerCase();
    const actorRole = row.actor_role.toLowerCase();
    const entityType = row.entity_type.toLowerCase();

    return (
      handoverCode.includes(normalizedSearch) ||
      entityId.includes(normalizedSearch) ||
      listingId.includes(normalizedSearch) ||
      action.includes(normalizedSearch) ||
      actorRole.includes(normalizedSearch) ||
      entityType.includes(normalizedSearch)
    );
  });
}

export function paginateAuditLogs(
  logs: readonly AuditLogRow[],
  page: number,
  pageSize: number,
): PaginatedAuditLogsResult {
  const safePageSize = Math.max(1, Math.min(50, Math.floor(pageSize)));
  const total = logs.length;
  const totalPages = Math.max(1, Math.ceil(total / safePageSize));
  const safePage = Math.max(1, Math.min(totalPages, Math.floor(page)));
  const start = (safePage - 1) * safePageSize;

  return {
    logs: logs.slice(start, start + safePageSize),
    pagination: {
      page: safePage,
      pageSize: safePageSize,
      total,
      totalPages,
      hasPrev: safePage > 1,
      hasNext: safePage < totalPages,
    },
  };
}

/**
 * Extracts concise, strictly zero-PII metadata summary chips for table/card display.
 */
export function formatAuditMetadataSummary(row: AuditLogRow): string[] {
  const meta = row.metadata;
  const chips: string[] = [];

  const prevStatus = getStringField(meta, "previous_status");
  const nextStatus = getStringField(meta, "new_status") ?? getStringField(meta, "status");
  if (prevStatus && nextStatus && prevStatus !== nextStatus) {
    chips.push(`${prevStatus} → ${nextStatus}`);
  } else if (nextStatus) {
    chips.push(`status: ${nextStatus}`);
  }

  const portions =
    getNumberField(meta, "claimed_portions") ?? getNumberField(meta, "quantity_portions");
  if (portions !== null) {
    chips.push(`${portions}p`);
  }

  const weightKg = getNumberField(meta, "weight_kg");
  if (weightKg !== null) {
    chips.push(`${weightKg} kg`);
  }

  const category = getStringField(meta, "food_category");
  if (category) {
    chips.push(category);
  }

  const podVerified = getBooleanField(meta, "pod_geofence_verified");
  const podDistance = getNumberField(meta, "pod_distance_m");
  if (podVerified === true) {
    chips.push(podDistance !== null ? `POD OK (${Math.round(podDistance)} m)` : "POD OK");
  } else if (podDistance !== null) {
    chips.push(`POD ${Math.round(podDistance)} m`);
  }

  const reseeded = getNumberField(meta, "reseeded_listings");
  const activeCount = getNumberField(meta, "active_listings_count");
  if (reseeded !== null) {
    chips.push(`reseeded: ${reseeded}`);
  }
  if (activeCount !== null) {
    chips.push(`active: ${activeCount}`);
  }

  const newVerified = getBooleanField(meta, "new_verified");
  if (newVerified !== null) {
    chips.push(`verified: ${newVerified ? "true" : "false"}`);
  }

  return chips;
}
