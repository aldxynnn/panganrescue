export type OrganizationType =
  | "hotel"
  | "bakery"
  | "restaurant"
  | "supermarket"
  | "orphanage"
  | "food_bank"
  | "street_outreach"
  | "individual";

export type UserRole = "donor" | "recipient" | "courier" | "admin";

export type PublicSignupRole = Exclude<UserRole, "admin">;

export type StorageType = "ambient" | "chilled" | "frozen";

export type ListingStatus =
  "available" | "urgent" | "claimed" | "picked_up" | "delivered" | "expired" | "cancelled";

export type ClaimStatus = "claimed" | "en_route" | "picked_up" | "delivered" | "cancelled";

export type VisualUrgency = "ok" | "urgent" | "critical" | "expired";

export type SafetyChecklist = {
  packaging_intact: boolean;
  no_spoilage_odor: boolean;
  temperature_verified: boolean;
  allergen_labeled?: boolean;
  notes?: string;
  cancel_reason?: string;
};

export type ProfileRow = {
  id: string;
  full_name: string;
  organization_name: string | null;
  organization_type: OrganizationType;
  role: UserRole;
  phone: string | null;
  verified: boolean;
  location: unknown | null;
  address: string | null;
  created_at: string;
};

export type ProfileInsert = {
  id: string;
  full_name: string;
  organization_name?: string | null;
  organization_type: OrganizationType;
  role: UserRole;
  phone?: string | null;
  verified?: boolean;
  location?: unknown | null;
  address?: string | null;
  created_at?: string;
};

export type ProfileUpdate = {
  full_name?: string;
  organization_name?: string | null;
  organization_type?: OrganizationType;
  role?: UserRole;
  phone?: string | null;
  verified?: boolean;
  location?: unknown | null;
  address?: string | null;
};

export type SurplusListingRow = {
  id: string;
  donor_id: string;
  title: string;
  food_category: string;
  storage_type: StorageType;
  quantity_portions: number;
  weight_kg: number;
  safe_until: string;
  status: ListingStatus;
  pickup_address: string;
  location: unknown;
  image_url: string | null;
  safety_notes: string | null;
  created_at: string;
  updated_at: string;
};

export type SurplusListingInsert = {
  id?: string;
  donor_id: string;
  title: string;
  food_category: string;
  storage_type: StorageType;
  quantity_portions: number;
  weight_kg: number;
  safe_until: string;
  status?: ListingStatus;
  pickup_address: string;
  location: unknown;
  image_url?: string | null;
  safety_notes?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type SurplusListingUpdate = {
  title?: string;
  food_category?: string;
  storage_type?: StorageType;
  quantity_portions?: number;
  weight_kg?: number;
  safe_until?: string;
  status?: ListingStatus;
  pickup_address?: string;
  location?: unknown;
  image_url?: string | null;
  safety_notes?: string | null;
  updated_at?: string;
};

export type ClaimRow = {
  id: string;
  listing_id: string;
  recipient_id: string;
  courier_id: string | null;
  claimed_portions: number;
  handover_code: string;
  status: ClaimStatus;
  safety_checklist: SafetyChecklist;
  pickup_photo_url: string | null;
  delivery_photo_url: string | null;
  pod_lat?: number | null;
  pod_lng?: number | null;
  pod_distance_m?: number | null;
  pod_geofence_verified?: boolean;
  claimed_at: string;
  delivered_at: string | null;
};

export type ClaimInsert = {
  id?: string;
  listing_id: string;
  recipient_id: string;
  courier_id?: string | null;
  claimed_portions: number;
  handover_code: string;
  status?: ClaimStatus;
  safety_checklist?: SafetyChecklist;
  pickup_photo_url?: string | null;
  delivery_photo_url?: string | null;
  pod_lat?: number | null;
  pod_lng?: number | null;
  pod_distance_m?: number | null;
  pod_geofence_verified?: boolean;
  claimed_at?: string;
  delivered_at?: string | null;
};

export type ClaimUpdate = {
  courier_id?: string | null;
  claimed_portions?: number;
  status?: ClaimStatus;
  safety_checklist?: SafetyChecklist;
  pickup_photo_url?: string | null;
  delivery_photo_url?: string | null;
  pod_lat?: number | null;
  pod_lng?: number | null;
  pod_distance_m?: number | null;
  pod_geofence_verified?: boolean;
  delivered_at?: string | null;
};

export type ImpactEventRow = {
  id: string;
  claim_id: string;
  weight_kg: number;
  portions: number;
  co2_saved_kg: number;
  recorded_at: string;
};

export type ImpactEventInsert = {
  id?: string;
  claim_id: string;
  weight_kg: number;
  portions: number;
  co2_saved_kg: number;
  recorded_at?: string;
};

export type ImpactEventUpdate = {
  weight_kg?: number;
  portions?: number;
  co2_saved_kg?: number;
  recorded_at?: string;
};

export type NearbySurplusListingRow = {
  id: string;
  donor_id: string;
  title: string;
  food_category: string;
  storage_type: StorageType;
  quantity_portions: number;
  weight_kg: number;
  safe_until: string;
  status: ListingStatus;
  pickup_address: string;
  image_url: string | null;
  safety_notes: string | null;
  created_at: string;
  updated_at: string;
  latitude: number;
  longitude: number;
  distance_km: number;
};

export type ProfileDirectoryRow = {
  id: string;
  full_name: string;
  organization_name: string | null;
  organization_type: OrganizationType;
  role: UserRole;
  verified: boolean;
};

export type PublicImpactTotals = {
  total_weight_kg: number;
  total_portions: number;
  total_co2_saved_kg: number;
  total_rescues: number;
  active_urgent_count: number;
};

export type DailyImpactTrendPoint = {
  date: string;
  weight_kg: number;
  portions: number;
  co2_saved_kg: number;
  rescues: number;
};

export type CategoryImpactBreakdown = {
  food_category: string;
  weight_kg: number;
  portions: number;
  co2_saved_kg: number;
  rescues: number;
};

export type RecentVerifiedRescue = {
  id: string;
  organization_name: string;
  organization_type: OrganizationType;
  area: string;
  food_category: string;
  portions: number;
  weight_kg: number;
  co2_saved_kg: number;
  delivered_at: string;
};

export type PublicImpactSummary = {
  totals: PublicImpactTotals;
  daily_trend: DailyImpactTrendPoint[];
  category_breakdown: CategoryImpactBreakdown[];
  recent_rescues: RecentVerifiedRescue[];
};

export type ReseedDemoSummary = {
  ok: boolean;
  skipped_reason?: string;
  cleaned_junk_listings: number;
  cleaned_junk_claims: number;
  cleaned_junk_impact_events: number;
  expired_stale_listings: number;
  reseeded_listings: number;
  active_listings_count: number;
  active_urgent_count: number;
  executed_at: string;
};

export type AuditActorRole = UserRole | "system" | "service_role";

export type AuditEntityType = "surplus_listing" | "claim" | "profile" | "corridor_demo" | "system";

export type AuditLogRow = {
  id: string;
  created_at: string;
  actor_id: string | null;
  actor_role: AuditActorRole;
  action: string;
  entity_type: AuditEntityType;
  entity_id: string | null;
  metadata: Record<string, unknown>;
};

export type AuditLogInsert = {
  id?: string;
  created_at?: string;
  actor_id?: string | null;
  actor_role?: AuditActorRole;
  action: string;
  entity_type: AuditEntityType;
  entity_id?: string | null;
  metadata?: Record<string, unknown>;
};

export type AuditLogUpdate = {
  metadata?: Record<string, unknown>;
};

export type SystemHealthTelemetry = {
  postgis_ready: boolean;
  active_listings_count: number;
  active_urgent_count: number;
  nearby_corridor_count: number;
  total_verified_rescues: number;
  checked_at: string;
};

export type ConcurrencySimAttemptResult = {
  acquired: boolean;
  http_status: number;
  outcome_code: "LOCK_ACQUIRED" | "DOUBLE_CLAIM_PREVENTED" | "SLOT_NOT_FOUND";
  lock_wait_ms: number;
  duration_ms: number;
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow;
        Insert: ProfileInsert;
        Update: ProfileUpdate;
        Relationships: [];
      };
      surplus_listings: {
        Row: SurplusListingRow;
        Insert: SurplusListingInsert;
        Update: SurplusListingUpdate;
        Relationships: [
          {
            foreignKeyName: "surplus_listings_donor_id_fkey";
            columns: ["donor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      claims: {
        Row: ClaimRow;
        Insert: ClaimInsert;
        Update: ClaimUpdate;
        Relationships: [
          {
            foreignKeyName: "claims_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "surplus_listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "claims_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "claims_courier_id_fkey";
            columns: ["courier_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      impact_events: {
        Row: ImpactEventRow;
        Insert: ImpactEventInsert;
        Update: ImpactEventUpdate;
        Relationships: [
          {
            foreignKeyName: "impact_events_claim_id_fkey";
            columns: ["claim_id"];
            isOneToOne: true;
            referencedRelation: "claims";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_logs: {
        Row: AuditLogRow;
        Insert: AuditLogInsert;
        Update: AuditLogUpdate;
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      claim_surplus_listing: {
        Args: {
          p_listing_id: string;
          p_portions: number;
        };
        Returns: ClaimRow;
      };
      assign_courier_to_claim: {
        Args: {
          p_claim_id: string;
        };
        Returns: ClaimRow;
      };
      confirm_claim_pickup: {
        Args: {
          p_claim_id: string;
          p_handover_code: string;
          p_safety_checklist: SafetyChecklist;
          p_photo_url?: string | null;
        };
        Returns: ClaimRow;
      };
      confirm_claim_delivery: {
        Args: {
          p_claim_id: string;
          p_photo_url?: string | null;
          p_pod_lat?: number | null;
          p_pod_lng?: number | null;
        };
        Returns: ClaimRow;
      };
      cancel_claim: {
        Args: {
          p_claim_id: string;
          p_reason?: string | null;
        };
        Returns: ClaimRow;
      };
      find_nearby_surplus_listings: {
        Args: {
          p_lat: number;
          p_lng: number;
          p_radius_km?: number;
          p_storage_type?: string | null;
          p_food_category?: string | null;
        };
        Returns: NearbySurplusListingRow[];
      };
      get_public_impact_summary: {
        Args: Record<PropertyKey, never>;
        Returns: PublicImpactSummary;
      };
      get_profile_directory: {
        Args: {
          p_ids: string[];
        };
        Returns: ProfileDirectoryRow[];
      };
      reseed_demo_corridor_listings: {
        Args: Record<PropertyKey, never>;
        Returns: ReseedDemoSummary;
      };
      get_system_health_telemetry: {
        Args: Record<PropertyKey, never>;
        Returns: SystemHealthTelemetry;
      };
      init_concurrency_sim_slot: {
        Args: {
          p_run_id: string;
        };
        Returns: boolean;
      };
      attempt_concurrency_sim_claim: {
        Args: {
          p_run_id: string;
          p_actor_label: string;
          p_hold_ms?: number;
        };
        Returns: ConcurrencySimAttemptResult;
      };
      cleanup_concurrency_sim_slot: {
        Args: {
          p_run_id: string;
        };
        Returns: boolean;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
