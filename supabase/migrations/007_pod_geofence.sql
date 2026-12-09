-- PanganRescue Phase 2 Migration: Geofenced Proof of Delivery (POD) Columns,
-- Storage RLS for Delivery Proof Uploads, and Server-Verified Geofence RPC
-- Strictly adheres to Supabase RLS security best practices (scalar auth.uid(), TO clauses, FOR UPDATE locking).

-- =============================================================================
-- 1. ADD GEOFENCED POD COLUMNS TO public.claims
-- =============================================================================

alter table public.claims
  add column if not exists pod_lat double precision,
  add column if not exists pod_lng double precision,
  add column if not exists pod_distance_m double precision,
  add column if not exists pod_geofence_verified boolean not null default false;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'claims_pod_lat_range_check'
      and conrelid = 'public.claims'::regclass
  ) then
    alter table public.claims
      add constraint claims_pod_lat_range_check
      check (pod_lat is null or (pod_lat between -90 and 90));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'claims_pod_lng_range_check'
      and conrelid = 'public.claims'::regclass
  ) then
    alter table public.claims
      add constraint claims_pod_lng_range_check
      check (pod_lng is null or (pod_lng between -180 and 180));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'claims_pod_coords_paired_check'
      and conrelid = 'public.claims'::regclass
  ) then
    alter table public.claims
      add constraint claims_pod_coords_paired_check
      check ((pod_lat is null and pod_lng is null) or (pod_lat is not null and pod_lng is not null));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'claims_pod_distance_non_negative_check'
      and conrelid = 'public.claims'::regclass
  ) then
    alter table public.claims
      add constraint claims_pod_distance_non_negative_check
      check (pod_distance_m is null or pod_distance_m >= 0);
  end if;
end;
$$;

create index if not exists claims_delivered_pod_verified_idx
  on public.claims (pod_geofence_verified)
  where status = 'delivered';

-- =============================================================================
-- 2. STORAGE RLS: ALLOW VERIFIED COURIERS & RECIPIENTS TO UPLOAD POD PHOTOS
--    Scoped strictly to their own <auth.uid()> folder in listing-images bucket.
-- =============================================================================

drop policy if exists "listing_images_pod_participant_insert" on storage.objects;
create policy "listing_images_pod_participant_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'listing-images'
    and (select private.current_user_role()) in ('courier', 'recipient', 'admin')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- =============================================================================
-- 3. UPGRADE confirm_claim_delivery() WITH AUTHORITATIVE POSTGIS GEOFENCE CHECK
-- =============================================================================

drop function if exists public.confirm_claim_delivery(uuid, text);

create or replace function public.confirm_claim_delivery(
  p_claim_id uuid,
  p_photo_url text default null,
  p_pod_lat double precision default null,
  p_pod_lng double precision default null
)
returns public.claims
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_caller_id uuid := auth.uid();
  v_caller_role text;
  v_claim public.claims%rowtype;
  v_listing public.surplus_listings%rowtype;
  v_rescued_weight_kg numeric(8, 2);
  v_co2_factor numeric;
  v_co2_saved_kg numeric(10, 2);
  v_target_location geography(Point, 4326);
  v_pod_point geography(Point, 4326);
  v_pod_distance_m double precision := null;
  v_pod_geofence_verified boolean := false;
begin
  if v_caller_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if (p_pod_lat is null) <> (p_pod_lng is null) then
    raise exception 'Both pod_lat and pod_lng must be provided together' using errcode = '22023';
  end if;

  if p_pod_lat is not null and (p_pod_lat < -90 or p_pod_lat > 90) then
    raise exception 'POD latitude must be between -90 and 90' using errcode = '22023';
  end if;

  if p_pod_lng is not null and (p_pod_lng < -180 or p_pod_lng > 180) then
    raise exception 'POD longitude must be between -180 and 180' using errcode = '22023';
  end if;

  select role into v_caller_role
  from public.profiles
  where id = v_caller_id;

  if v_caller_role is null then
    raise exception 'Profile required to confirm delivery' using errcode = '42501';
  end if;

  -- Consistent lock ordering: claims -> surplus_listings
  select * into v_claim
  from public.claims
  where id = p_claim_id
  for update;

  if not found then
    raise exception 'Claim not found' using errcode = 'P0002';
  end if;

  select * into v_listing
  from public.surplus_listings
  where id = v_claim.listing_id
  for update;

  if not found then
    raise exception 'Associated surplus listing not found' using errcode = 'P0002';
  end if;

  if v_caller_role <> 'admin'
     and v_claim.courier_id is distinct from v_caller_id
     and v_claim.recipient_id is distinct from v_caller_id then
    raise exception 'Only the assigned courier, recipient, or admin may confirm delivery'
      using errcode = '42501';
  end if;

  if v_claim.status <> 'picked_up' then
    raise exception 'Claim must be picked_up before confirming delivery' using errcode = 'P0001';
  end if;

  -- Server-authoritative PostGIS geofence calculation (<= 250 m from recipient target or listing fallback)
  if p_pod_lat is not null and p_pod_lng is not null then
    select coalesce(p.location, v_listing.location)
    into v_target_location
    from public.profiles p
    where p.id = v_claim.recipient_id;

    if v_target_location is null then
      v_target_location := v_listing.location;
    end if;

    if v_target_location is not null then
      v_pod_point := st_setsrid(st_makepoint(p_pod_lng, p_pod_lat), 4326)::geography;
      v_pod_distance_m := round(st_distance(v_pod_point, v_target_location)::numeric, 2)::double precision;
      v_pod_geofence_verified := (v_pod_distance_m <= 250.0);
    end if;
  end if;

  v_rescued_weight_kg := round(
    greatest(
      0.01,
      (v_listing.weight_kg * v_claim.claimed_portions::numeric)
        / greatest(v_listing.quantity_portions, 1)::numeric
    ),
    2
  );

  -- Category CO2 factors mirrored from src/lib/domain/impact.ts
  v_co2_factor := case lower(trim(v_listing.food_category))
    when 'prepared_meal' then 2.8
    when 'protein' then 4.2
    when 'dairy' then 3.1
    when 'bakery' then 1.7
    when 'produce' then 1.4
    when 'packaged' then 2.0
    else 2.5
  end;

  v_co2_saved_kg := round(v_rescued_weight_kg * v_co2_factor, 2);

  update public.surplus_listings
  set status = 'delivered',
      updated_at = now()
  where id = v_listing.id;

  update public.claims
  set status = 'delivered',
      delivery_photo_url = nullif(trim(coalesce(p_photo_url, '')), ''),
      delivered_at = now(),
      pod_lat = p_pod_lat,
      pod_lng = p_pod_lng,
      pod_distance_m = v_pod_distance_m,
      pod_geofence_verified = v_pod_geofence_verified
  where id = p_claim_id
  returning * into v_claim;

  insert into public.impact_events (
    claim_id,
    weight_kg,
    portions,
    co2_saved_kg,
    recorded_at
  ) values (
    v_claim.id,
    v_rescued_weight_kg,
    v_claim.claimed_portions,
    v_co2_saved_kg,
    now()
  )
  on conflict (claim_id) do nothing;

  return v_claim;
end;
$$;

revoke all on function public.confirm_claim_delivery(uuid, text, double precision, double precision)
  from public, anon;
grant execute on function public.confirm_claim_delivery(uuid, text, double precision, double precision)
  to authenticated;
