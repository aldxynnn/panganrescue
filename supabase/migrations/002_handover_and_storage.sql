-- PanganRescue Phase 2 Migration: Storage Bucket, RLS & Atomic Handover RPCs
-- Strictly adheres to Supabase security best practices (scalar auth.uid(), TO clauses, FOR UPDATE locking)

-- =============================================================================
-- 1. SUPABASE STORAGE BUCKET: listing-images (5 MB, JPEG/PNG/WebP, Public Read)
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'listing-images',
  'listing-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "listing_images_public_read" on storage.objects;
create policy "listing_images_public_read"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'listing-images');

drop policy if exists "listing_images_donor_insert" on storage.objects;
create policy "listing_images_donor_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'listing-images'
    and (select private.current_user_role()) in ('donor', 'admin')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "listing_images_donor_update" on storage.objects;
create policy "listing_images_donor_update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'listing-images'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select private.current_user_role()) = 'admin'
    )
  )
  with check (
    bucket_id = 'listing-images'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select private.current_user_role()) = 'admin'
    )
  );

drop policy if exists "listing_images_donor_delete" on storage.objects;
create policy "listing_images_donor_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'listing-images'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select private.current_user_role()) = 'admin'
    )
  );

-- =============================================================================
-- 2. POSTGIS COMPUTED COORDINATE HELPERS FOR TYPED API READOUTS
-- =============================================================================

create or replace function public.latitude(listing public.surplus_listings)
returns double precision
language sql
immutable
security invoker
set search_path = public, extensions
as $$
  select st_y(listing.location::geometry);
$$;

create or replace function public.longitude(listing public.surplus_listings)
returns double precision
language sql
immutable
security invoker
set search_path = public, extensions
as $$
  select st_x(listing.location::geometry);
$$;

revoke all on function public.latitude(public.surplus_listings) from public;
grant execute on function public.latitude(public.surplus_listings) to anon, authenticated;

revoke all on function public.longitude(public.surplus_listings) from public;
grant execute on function public.longitude(public.surplus_listings) to anon, authenticated;

-- =============================================================================
-- 3. ATOMIC COURIER DISPATCH, SAFETY PICKUP, DELIVERY & CANCELLATION RPCS
-- =============================================================================

-- 3a. Assign courier to claimed listing (claimed -> en_route)
create or replace function public.assign_courier_to_claim(
  p_claim_id uuid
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
begin
  if v_caller_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select role into v_caller_role
  from public.profiles
  where id = v_caller_id;

  if v_caller_role is null or v_caller_role not in ('courier', 'admin') then
    raise exception 'Only verified couriers or admins may accept pickups' using errcode = '42501';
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

  if v_listing.safe_until <= now() or v_listing.status = 'expired' then
    raise exception 'Listing has expired and is locked for food safety' using errcode = 'P0001';
  end if;

  if v_claim.status <> 'claimed' or v_claim.courier_id is not null then
    raise exception 'Claim is no longer available for courier assignment' using errcode = 'P0001';
  end if;

  update public.claims
  set courier_id = v_caller_id,
      status = 'en_route'
  where id = p_claim_id
  returning * into v_claim;

  return v_claim;
end;
$$;

revoke all on function public.assign_courier_to_claim(uuid) from public, anon;
grant execute on function public.assign_courier_to_claim(uuid) to authenticated;

-- 3b. Confirm pickup with handover code + mandatory food safety checklist + expiry lock
create or replace function public.confirm_claim_pickup(
  p_claim_id uuid,
  p_handover_code text,
  p_safety_checklist jsonb,
  p_photo_url text default null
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
  v_normalized_code text;
begin
  if v_caller_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select role into v_caller_role
  from public.profiles
  where id = v_caller_id;

  if v_caller_role is null or v_caller_role not in ('courier', 'admin') then
    raise exception 'Only couriers or admins may confirm pickup' using errcode = '42501';
  end if;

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

  if v_caller_role <> 'admin' and v_claim.courier_id is distinct from v_caller_id then
    raise exception 'Only the assigned courier may confirm pickup' using errcode = '42501';
  end if;

  if v_claim.status <> 'en_route' then
    raise exception 'Claim must be en_route before confirming pickup' using errcode = 'P0001';
  end if;

  if v_listing.safe_until <= now() or v_listing.status = 'expired' then
    raise exception 'Listing has expired and is locked for food safety' using errcode = 'P0001';
  end if;

  -- Normalize handover code (supports PR-XXXXXX, bare XXXXXX, or panganrescue:handover:PR-XXXXXX)
  v_normalized_code := upper(trim(coalesce(p_handover_code, '')));
  if v_normalized_code like 'PANGANRESCUE:HANDOVER:%' then
    v_normalized_code := substr(v_normalized_code, length('PANGANRESCUE:HANDOVER:') + 1);
  end if;
  if char_length(v_normalized_code) = 6 and v_normalized_code !~ '^PR-' then
    v_normalized_code := 'PR-' || v_normalized_code;
  end if;

  if v_normalized_code = '' or v_normalized_code <> upper(trim(v_claim.handover_code)) then
    raise exception 'Invalid handover verification code' using errcode = '22023';
  end if;

  -- Enforce mandatory food safety checklist checks
  if p_safety_checklist is null or jsonb_typeof(p_safety_checklist) <> 'object' then
    raise exception 'Food safety checklist must be a JSON object' using errcode = '22023';
  end if;

  if coalesce((p_safety_checklist -> 'packaging_intact') = 'true'::jsonb, false) is not true
     or coalesce((p_safety_checklist -> 'no_spoilage_odor') = 'true'::jsonb, false) is not true
     or coalesce((p_safety_checklist -> 'temperature_verified') = 'true'::jsonb, false) is not true then
    raise exception 'All mandatory food safety checks (packaging, odor, temperature) must pass before pickup'
      using errcode = '22023';
  end if;

  update public.surplus_listings
  set status = 'picked_up',
      updated_at = now()
  where id = v_listing.id;

  update public.claims
  set status = 'picked_up',
      safety_checklist = p_safety_checklist,
      pickup_photo_url = nullif(trim(coalesce(p_photo_url, '')), '')
  where id = p_claim_id
  returning * into v_claim;

  return v_claim;
end;
$$;

revoke all on function public.confirm_claim_pickup(uuid, text, jsonb, text) from public, anon;
grant execute on function public.confirm_claim_pickup(uuid, text, jsonb, text) to authenticated;

-- 3c. Confirm delivery + atomically record verified impact_events row
create or replace function public.confirm_claim_delivery(
  p_claim_id uuid,
  p_photo_url text default null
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
begin
  if v_caller_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select role into v_caller_role
  from public.profiles
  where id = v_caller_id;

  if v_caller_role is null then
    raise exception 'Profile required to confirm delivery' using errcode = '42501';
  end if;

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
      delivered_at = now()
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

revoke all on function public.confirm_claim_delivery(uuid, text) from public, anon;
grant execute on function public.confirm_claim_delivery(uuid, text) to authenticated;

-- 3d. Cancel active claim atomically and restore listing status
create or replace function public.cancel_claim(
  p_claim_id uuid,
  p_reason text default null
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
  v_restored_status text;
  v_clean_reason text;
  v_next_checklist jsonb;
begin
  if v_caller_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select role into v_caller_role
  from public.profiles
  where id = v_caller_id;

  if v_caller_role is null then
    raise exception 'Profile required to cancel claim' using errcode = '42501';
  end if;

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
     and v_claim.recipient_id is distinct from v_caller_id
     and v_claim.courier_id is distinct from v_caller_id
     and v_listing.donor_id is distinct from v_caller_id then
    raise exception 'You do not have permission to cancel this claim' using errcode = '42501';
  end if;

  if v_claim.status not in ('claimed', 'en_route') then
    raise exception 'Only claimed or en_route claims may be cancelled' using errcode = 'P0001';
  end if;

  v_restored_status := case
    when v_listing.safe_until <= now() then 'expired'
    when v_listing.safe_until <= now() + interval '2 hours' then 'urgent'
    else 'available'
  end;

  v_clean_reason := nullif(trim(coalesce(p_reason, '')), '');
  v_next_checklist := case
    when v_clean_reason is not null then
      coalesce(v_claim.safety_checklist, '{}'::jsonb) || jsonb_build_object('cancel_reason', v_clean_reason)
    else
      coalesce(v_claim.safety_checklist, '{}'::jsonb)
  end;

  update public.claims
  set status = 'cancelled',
      safety_checklist = v_next_checklist
  where id = p_claim_id
  returning * into v_claim;

  update public.surplus_listings
  set status = v_restored_status,
      updated_at = now()
  where id = v_listing.id;

  return v_claim;
end;
$$;

revoke all on function public.cancel_claim(uuid, text) from public, anon;
grant execute on function public.cancel_claim(uuid, text) to authenticated;
