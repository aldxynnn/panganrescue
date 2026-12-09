import {
  filterAuditLogs,
  paginateAuditLogs,
  type AdminAuditLogsQueryInput,
  type PaginatedAuditLogsResult,
} from "@/lib/domain/audit-log";
import type { AdminOrganizationsQueryInput } from "@/lib/validators/admin";
import { ServiceError, type AppSupabaseClient } from "@/services/listings";
import type { AuditLogRow, OrganizationType, UserRole } from "@/types/database";

export interface AdminOrganizationRecord {
  id: string;
  full_name: string;
  organization_name: string | null;
  organization_type: OrganizationType;
  role: UserRole;
  phone: string | null;
  verified: boolean;
  address: string | null;
  created_at: string;
}

export async function listOrganizationsForAdmin(
  supabase: AppSupabaseClient,
  query: AdminOrganizationsQueryInput,
): Promise<AdminOrganizationRecord[]> {
  let builder = supabase
    .from("profiles")
    .select(
      "id, full_name, organization_name, organization_type, role, phone, verified, address, created_at",
    )
    .order("verified", { ascending: true })
    .order("created_at", { ascending: false })
    .limit(150);

  if (query.role) {
    builder = builder.eq("role", query.role);
  }

  if (query.verified === "true") {
    builder = builder.eq("verified", true);
  } else if (query.verified === "false") {
    builder = builder.eq("verified", false);
  }

  const { data, error } = await builder;
  if (error) {
    throw new ServiceError(
      error.code === "42501" ? 403 : 500,
      error.code ?? "ADMIN_ORGANIZATIONS_QUERY_FAILED",
      error.message,
    );
  }

  const records = (data ?? []) as AdminOrganizationRecord[];
  const searchTerm = query.search?.trim().toLowerCase();
  if (!searchTerm) {
    return records;
  }

  return records.filter((row) => {
    const org = (row.organization_name ?? "").toLowerCase();
    const name = row.full_name.toLowerCase();
    const addr = (row.address ?? "").toLowerCase();
    return org.includes(searchTerm) || name.includes(searchTerm) || addr.includes(searchTerm);
  });
}

export async function updateOrganizationVerification(
  supabase: AppSupabaseClient,
  profileId: string,
  verified: boolean,
): Promise<AdminOrganizationRecord> {
  const { data, error } = await supabase
    .from("profiles")
    .update({ verified })
    .eq("id", profileId)
    .select(
      "id, full_name, organization_name, organization_type, role, phone, verified, address, created_at",
    )
    .maybeSingle();

  if (error) {
    throw new ServiceError(
      error.code === "42501" ? 403 : 400,
      error.code ?? "VERIFY_ORGANIZATION_FAILED",
      error.message,
    );
  }

  if (!data) {
    throw new ServiceError(404, "ORGANIZATION_NOT_FOUND", "Organization profile not found.");
  }

  return data as AdminOrganizationRecord;
}

export async function listAuditLogsForAdmin(
  supabase: AppSupabaseClient,
  query: AdminAuditLogsQueryInput,
): Promise<PaginatedAuditLogsResult> {
  const searchTerm = query.search?.trim() ?? "";

  if (!searchTerm) {
    const from = (query.page - 1) * query.pageSize;
    const to = from + query.pageSize - 1;

    let builder = supabase
      .from("audit_logs")
      .select("id, created_at, actor_id, actor_role, action, entity_type, entity_id, metadata", {
        count: "exact",
      })
      .order("created_at", { ascending: false })
      .range(from, to);

    if (query.action) {
      builder = builder.eq("action", query.action);
    }
    if (query.entityType) {
      builder = builder.eq("entity_type", query.entityType);
    }

    const { data, error, count } = await builder;
    if (error) {
      throw new ServiceError(
        error.code === "42501" ? 403 : 500,
        error.code ?? "ADMIN_AUDIT_LOGS_QUERY_FAILED",
        error.message,
      );
    }

    const total = count ?? data?.length ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
    const safePage = Math.max(1, Math.min(totalPages, query.page));

    return {
      logs: (data ?? []) as AuditLogRow[],
      pagination: {
        page: safePage,
        pageSize: query.pageSize,
        total,
        totalPages,
        hasPrev: safePage > 1,
        hasNext: safePage < totalPages,
      },
    };
  }

  // Search mode: load bounded window with RLS enforced, then apply pure zero-injection filter & pagination
  let builder = supabase
    .from("audit_logs")
    .select("id, created_at, actor_id, actor_role, action, entity_type, entity_id, metadata")
    .order("created_at", { ascending: false })
    .limit(500);

  if (query.action) {
    builder = builder.eq("action", query.action);
  }
  if (query.entityType) {
    builder = builder.eq("entity_type", query.entityType);
  }

  const { data, error } = await builder;
  if (error) {
    throw new ServiceError(
      error.code === "42501" ? 403 : 500,
      error.code ?? "ADMIN_AUDIT_LOGS_QUERY_FAILED",
      error.message,
    );
  }

  const filtered = filterAuditLogs((data ?? []) as AuditLogRow[], {
    action: query.action,
    entityType: query.entityType,
    search: searchTerm,
  });

  return paginateAuditLogs(filtered, query.page, query.pageSize);
}
