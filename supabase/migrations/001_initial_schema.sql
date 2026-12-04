-- PanganRescue Phase 1 Initial Schema
-- PostgreSQL + PostGIS + Strict Row Level Security + Atomic Claim RPC

create extension if not exists pgcrypto;
create extension if not exists postgis;

create schema if not exists private;

-- =============================================================================
-- 1. TABLES & INTEGRITY CONSTRAINTS
-- =============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) >= 2),
  organization_name text,
  organization_type text not null check (
    organization_type in (
      'hotel',
      'bakery',
      'restaurant',
      'supermarket',
      'orphanage',
      'food_bank',
      'street_outreach',
      'individual'
    )
  ),
  role text not null check (role in ('donor', 'recipient', 'courier', 'admin')),
  phone text,
  verified boolean not null default false,
  location geography(Point, 4326),
  address text,
  created_at timestamptz not null default now()
);

create table if not exists public.surplus_listings (
  id uuid primary key default gen_random_uuid(),
  donor_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(trim(title)) >= 3),
  food_category text not null check (char_length(trim(food_category)) >= 2),
  storage_type text not null check (storage_type in ('ambient', 'chilled', 'frozen')),
  quantity_portions integer not null check (quantity_portions > 0),
  weight_kg numeric(8, 2) not null check (weight_kg > 0),
  safe_until timestamptz not null,
  status text not null default 'available' check (
    status in (
      'available',
      'urgent',
      'claimed',
      'picked_up',
      'delivered',
      'expired',
      'cancelled'
    )
  ),
  pickup_address text not null check (char_length(trim(pickup_address)) >= 5),
  location geography(Point, 4326) not null,
  image_url text,
  safety_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.claims (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.surplus_listings (id) on delete restrict,
  recipient_id uuid not null references public.profiles (id) on delete restrict,
  courier_id uuid references public.profiles (id) on delete set null,
  claimed_portions integer not null check (claimed_portions > 0),
  handover_code text not null unique,
  status text not null default 'claimed' check (
    status in ('claimed', 'en_route', 'picked_up', 'delivered', 'cancelled')
  ),
  safety_checklist jsonb not null default '{}'::jsonb,
  pickup_photo_url text,
  delivery_photo_url text,
  claimed_at timestamptz not null default now(),
  delivered_at timestamptz
);

create table if not exists public.impact_events (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null unique references public.claims (id) on delete restrict,
  weight_kg numeric(8, 2) not null check (weight_kg > 0),
  portions integer not null check (portions > 0),
  co2_saved_kg numeric(10, 2) not null check (co2_saved_kg >= 0),
  recorded_at timestamptz not null default now()
);

-- =============================================================================
-- 2. INDEXES (POSTGIS GIST, FOREIGN KEYS, STATUS & CONCURRENCY)
-- =============================================================================

create index if not exists profiles_location_gist_idx
  on public.profiles using gist (location);

create index if not exists profiles_role_verified_idx
  on public.profiles (role, verified);

create index if not exists surplus_listings_donor_id_idx
  on public.surplus_listings (donor_id);

create index if not exists surplus_listings_location_gist_idx
  on public.surplus_listings using gist (location);

create index if not exists surplus_listings_status_safe_until_idx
  on public.surplus_listings (status, safe_until);

create index if not exists claims_listing_id_idx
  on public.claims (listing_id);

create index if not exists claims_recipient_id_idx
  on public.claims (recipient_id);

create index if not exists claims_courier_id_idx
  on public.claims (courier_id);

create index if not exists claims_status_idx
  on public.claims (status);

-- Prevent concurrent active double-claims on the same listing at the DB constraint layer
create unique index if not exists claims_one_active_per_listing_idx
  on public.claims (listing_id)
  where status <> 'cancelled';

create index if not exists impact_events_recorded_at_idx
  on public.impact_events (recorded_at desc);

-- =============================================================================
-- 3. HELPER FUNCTIONS & TRIGGERS
-- =============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists surplus_listings_set_updated_at on public.surplus_listings;
create trigger surplus_listings_set_updated_at
  before update on public.surplus_listings
  for each row
  execute function public.set_updated_at();

-- Private role lookup for RLS policies (reads profiles, never mutable user_metadata)
create or replace function private.current_user_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role
  from public.profiles
  where id = (select auth.uid());
$$;

revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
revoke all on function private.current_user_role() from public, anon;
grant execute on function private.current_user_role() to authenticated;

-- Prevent non-admin users from escalating their role or self-verifying
create or replace function private.guard_profile_sensitive_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
begin
  if v_uid is null then
    -- Allow privileged SQL migrations / service maintenance without JWT context
    return new;
  end if;

  select role into v_role
  from public.profiles
  where id = v_uid;

  if v_role is distinct from 'admin' then
    if new.role is distinct from old.role then
      raise exception 'Only administrators may modify profile role' using errcode = '42501';
    end if;
    if new.verified is distinct from old.verified then
      raise exception 'Only administrators may modify verification status' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_guard_sensitive_columns on public.profiles;
create trigger profiles_guard_sensitive_columns
  before update on public.profiles
  for each row
  execute function private.guard_profile_sensitive_columns();

-- Auto-create profile safely on auth.users signup (never trusting client role='admin')
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_raw_role text := coalesce(new.raw_user_meta_data ->> 'role', 'recipient');
  v_raw_org_type text := coalesce(new.raw_user_meta_data ->> 'organization_type', 'individual');
  v_safe_role text;
  v_safe_org_type text;
  v_full_name text;
begin
  v_safe_role := case
    when v_raw_role in ('donor', 'recipient', 'courier') then v_raw_role
    else 'recipient'
  end;

  v_safe_org_type := case
    when v_raw_org_type in (
      'hotel',
      'bakery',
      'restaurant',
      'supermarket',
      'orphanage',
      'food_bank',
      'street_outreach',
      'individual'
    ) then v_raw_org_type
    else 'individual'
  end;

  v_full_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');
  if v_full_name is null or char_length(v_full_name) < 2 then
    v_full_name := coalesce(split_part(new.email, '@', 1), 'Relawan Pangan');
  end if;

  insert into public.profiles (
    id,
    full_name,
    organization_name,
    organization_type,
    role,
    phone,
    verified,
    address
  ) values (
    new.id,
    v_full_name,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'organization_name', '')), ''),
    v_safe_org_type,
    v_safe_role,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'phone', '')), ''),
    false,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'address', '')), '')
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- =============================================================================
-- 4. EXPLICIT GRANTS & STRICT ROW LEVEL SECURITY (RLS)
-- =============================================================================

grant usage on schema public to anon, authenticated;

revoke all on public.profiles from public, anon, authenticated;
grant select, insert, update on public.profiles to authenticated;

revoke all on public.surplus_listings from public, anon, authenticated;
grant select on public.surplus_listings to anon;
grant select, insert, update on public.surplus_listings to authenticated;

revoke all on public.claims from public, anon, authenticated;
grant select, insert, update on public.claims to authenticated;

revoke all on public.impact_events from public, anon, authenticated;
grant select on public.impact_events to anon, authenticated;
grant insert, update, delete on public.impact_events to authenticated;

alter table public.profiles enable row level security;
alter table public.profiles force row level security;

alter table public.surplus_listings enable row level security;
alter table public.surplus_listings force row level security;

alter table public.claims enable row level security;
alter table public.claims force row level security;

alter table public.impact_events enable row level security;
alter table public.impact_events force row level security;

-- ---- PROFILES POLICIES ----
create policy "profiles_authenticated_select"
  on public.profiles
  for select
  to authenticated
  using (true);

create policy "profiles_self_insert"
  on public.profiles
  for insert
  to authenticated
  with check (
    (select auth.uid()) = id
    and role in ('donor', 'recipient', 'courier')
    and verified = false
  );

create policy "profiles_self_update"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "profiles_admin_all"
  on public.profiles
  for all
  to authenticated
  using ((select private.current_user_role()) = 'admin')
  with check ((select private.current_user_role()) = 'admin');

-- ---- SURPLUS LISTINGS POLICIES ----
create policy "surplus_listings_public_active_select"
  on public.surplus_listings
  for select
  to anon, authenticated
  using (
    status in ('available', 'urgent')
    and safe_until > now()
  );

create policy "surplus_listings_donor_select_own"
  on public.surplus_listings
  for select
  to authenticated
  using ((select auth.uid()) = donor_id);

create policy "surplus_listings_claim_participant_select"
  on public.surplus_listings
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.claims c
      where c.listing_id = surplus_listings.id
        and (
          c.recipient_id = (select auth.uid())
          or c.courier_id = (select auth.uid())
          or (
            (select private.current_user_role()) = 'courier'
            and c.courier_id is null
            and c.status = 'claimed'
          )
        )
    )
  );

create policy "surplus_listings_donor_insert"
  on public.surplus_listings
  for insert
  to authenticated
  with check (
    (select auth.uid()) = donor_id
    and (select private.current_user_role()) in ('donor', 'admin')
  );

create policy "surplus_listings_donor_update_own"
  on public.surplus_listings
  for update
  to authenticated
  using ((select auth.uid()) = donor_id)
  with check ((select auth.uid()) = donor_id);

create policy "surplus_listings_admin_all"
  on public.surplus_listings
  for all
  to authenticated
  using ((select private.current_user_role()) = 'admin')
  with check ((select private.current_user_role()) = 'admin');

-- ---- CLAIMS POLICIES ----
create policy "claims_participant_select"
  on public.claims
  for select
  to authenticated
  using (
    recipient_id = (select auth.uid())
    or courier_id = (select auth.uid())
    or exists (
      select 1
      from public.surplus_listings sl
      where sl.id = claims.listing_id
        and sl.donor_id = (select auth.uid())
    )
    or (
      (select private.current_user_role()) = 'courier'
      and courier_id is null
      and status = 'claimed'
    )
  );

-- Standard users MUST claim via atomic RPC claim_surplus_listing(); only admin can direct-insert
create policy "claims_admin_insert"
  on public.claims
  for insert
  to authenticated
  with check ((select private.current_user_role()) = 'admin');

create policy "claims_recipient_update_own"
  on public.claims
  for update
  to authenticated
  using (recipient_id = (select auth.uid()))
  with check (recipient_id = (select auth.uid()));

create policy "claims_courier_update_assigned_or_accept"
  on public.claims
  for update
  to authenticated
  using (
    (select private.current_user_role()) = 'courier'
    and (
      courier_id = (select auth.uid())
      or (courier_id is null and status = 'claimed')
    )
  )
  with check (
    (select private.current_user_role()) = 'courier'
    and courier_id = (select auth.uid())
  );

create policy "claims_admin_all"
  on public.claims
  for all
  to authenticated
  using ((select private.current_user_role()) = 'admin')
  with check ((select private.current_user_role()) = 'admin');

-- ---- IMPACT EVENTS POLICIES ----
create policy "impact_events_public_select"
  on public.impact_events
  for select
  to anon, authenticated
  using (true);

create policy "impact_events_admin_write"
  on public.impact_events
  for all
  to authenticated
  using ((select private.current_user_role()) = 'admin')
  with check ((select private.current_user_role()) = 'admin');

-- =============================================================================
-- 5. ATOMIC CONCURRENCY-SAFE CLAIM RPC
-- =============================================================================

create or replace function public.claim_surplus_listing(
  p_listing_id uuid,
  p_portions integer
)
returns public.claims
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_caller_id uuid := auth.uid();
  v_caller_role text;
  v_listing public.surplus_listings%rowtype;
  v_handover_code text;
  v_claim public.claims%rowtype;
begin
  if v_caller_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select role into v_caller_role
  from public.profiles
  where id = v_caller_id;

  if v_caller_role is null or v_caller_role not in ('recipient', 'admin') then
    raise exception 'Only recipient organizations or admins can claim listings' using errcode = '42501';
  end if;

  if p_portions is null or p_portions <= 0 then
    raise exception 'Claimed portions must be greater than zero' using errcode = '22023';
  end if;

  -- Lock listing row until transaction commit to eliminate race-condition double claims
  select * into v_listing
  from public.surplus_listings
  where id = p_listing_id
  for update;

  if not found then
    raise exception 'Surplus listing not found' using errcode = 'P0002';
  end if;

  if v_listing.donor_id = v_caller_id then
    raise exception 'Donors cannot claim their own listing' using errcode = '42501';
  end if;

  if v_listing.safe_until <= now() or v_listing.status = 'expired' then
    raise exception 'Listing has expired and is locked for food safety' using errcode = 'P0001';
  end if;

  if v_listing.status not in ('available', 'urgent') then
    raise exception 'Listing has already been claimed or closed' using errcode = 'P0001';
  end if;

  if p_portions > v_listing.quantity_portions then
    raise exception 'Requested portions exceed available quantity' using errcode = '22023';
  end if;

  v_handover_code := 'PR-' || upper(encode(gen_random_bytes(3), 'hex'));

  update public.surplus_listings
  set status = 'claimed',
      updated_at = now()
  where id = p_listing_id;

  insert into public.claims (
    listing_id,
    recipient_id,
    claimed_portions,
    handover_code,
    status,
    safety_checklist
  ) values (
    p_listing_id,
    v_caller_id,
    p_portions,
    v_handover_code,
    'claimed',
    jsonb_build_object(
      'packaging_intact', false,
      'temperature_verified', false,
      'allergen_labeled', false
    )
  )
  returning * into v_claim;

  return v_claim;
end;
$$;

revoke all on function public.claim_surplus_listing(uuid, integer) from public, anon;
grant execute on function public.claim_surplus_listing(uuid, integer) to authenticated;
