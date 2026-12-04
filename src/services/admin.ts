import type { AdminOrganizationsQueryInput } from "@/lib/validators/admin";
import { ServiceError, type AppSupabaseClient } from "@/services/listings";
import type { OrganizationType, UserRole } from "@/types/database";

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
