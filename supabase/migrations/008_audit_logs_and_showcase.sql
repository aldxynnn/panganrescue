-- PanganRescue Phase 3 (v2.0.0) Migration: Admin Operations Audit Log,
-- Automated Critical Action Triggers, Live PostGIS Health Telemetry RPC,
-- and Isolated Concurrency Lock-Probe Primitives.
-- Strictly adheres to Supabase RLS security best practices (scalar auth.uid(),
-- TO clauses, FORCE ROW LEVEL SECURITY, explicit search_path, zero raw PII).

-- =============================================================================
-- 1. OPERATIONS AUDIT LOG TABLE (APPEND-ONLY FROM TRIGGERS / SERVICE ROLE)
-- =============================================================================

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  actor_id uuid references auth.users (id) on delete set null,
  actor_role text not null default 'system' check (
    actor_role in ('donor', 'recipient', 'courier', 'admin', 'system', 'service_role')
  ),
  action text not null check (char_length(trim(action)) between 3 and 80),
  entity_type text not null check (
    entity_type in ('surplus_listing', 'claim', 'profile', 'corridor_demo', 'system')
  ),
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object')
);

create index if not exists audit_logs_created_at_idx
  on public.audit_logs (created_at desc);

create index if not exists audit_logs_action_created_at_idx
  on public.audit_logs (action, created_at desc);

create index if not exists audit_logs_entity_idx
  on public.audit_logs (entity_type, entity_id);

create index if not exists audit_logs_actor_id_idx
  on public.audit_logs (actor_id)
  where actor_id is not null;

create index if not exists audit_logs_handover_code_idx
  on public.audit_logs ((metadata ->> 'handover_code'))
  where metadata ? 'handover_code';

-- Strict RLS: ONLY admin role may SELECT; ZERO direct INSERT/UPDATE/DELETE from client roles
revoke all on public.audit_logs from public, anon, authenticated;
grant select on public.audit_logs to authenticated;

alter table public.audit_logs enable row level security;
alter table public.audit_logs force row level security;

drop policy if exists "audit_logs_admin_select" on public.audit_logs;
create policy "audit_logs_admin_select"
  on public.audit_logs
  for select
  to authenticated
  using ((select private.current_user_role()) = 'admin');

-- =============================================================================
-- 2. ZERO-PII INTERNAL AUDIT LOG WRITER & CRITICAL ACTION TRIGGERS
-- =============================================================================

create or replace function private.record_audit_log(
  p_actor_id uuid,
  p_actor_role text,
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := coalesce(p_actor_id, auth.uid());
  v_resolved_role text := nullif(trim(coalesce(p_actor_role, '')), '');
  v_safe_metadata jsonb := coalesce(p_metadata, '{}'::jsonb);
begin
  if v_resolved_role is null and v_actor_id is not null then
    select p.role
    into v_resolved_role
    from public.profiles p
    where p.id = v_actor_id;
  end if;

  if v_resolved_role is null or v_resolved_role not in (
    'donor',
    'recipient',
    'courier',
    'admin',
    'system',
    'service_role'
  ) then
    v_resolved_role := case
      when current_user = 'service_role' then 'service_role'
      else 'system'
    end;
  end if;

  if jsonb_typeof(v_safe_metadata) <> 'object' then
    v_safe_metadata := '{}'::jsonb;
  end if;

  -- Defense-in-depth: strip any raw PII or secret keys before writing
  v_safe_metadata := v_safe_metadata
    - 'email'
    - 'phone'
    - 'mobile'
    - 'whatsapp'
    - 'ip'
    - 'client_ip'
    - 'address'
    - 'pickup_address'
    - 'password'
    - 'token'
    - 'secret'
    - 'authorization';

  insert into public.audit_logs (
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    metadata
  ) values (
    v_actor_id,
    v_resolved_role,
    left(trim(p_action), 80),
    p_entity_type,
    p_entity_id,
    v_safe_metadata
  );
end;
$$;

revoke all on function private.record_audit_log(uuid, text, text, text, uuid, jsonb)
  from public, anon, authenticated;

-- Trigger 2a: Audit surplus_listings inserts (zero PII)
create or replace function private.audit_surplus_listing_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_setting('panganrescue.suppress_row_audit', true) = 'true' then
    return new;
  end if;

  perform private.record_audit_log(
    coalesce(auth.uid(), new.donor_id),
    null,
    'listing.created',
    'surplus_listing',
    new.id,
    jsonb_build_object(
      'food_category', new.food_category,
      'storage_type', new.storage_type,
      'quantity_portions', new.quantity_portions,
      'weight_kg', new.weight_kg,
      'status', new.status,
      'safe_until', new.safe_until
    )
  );

  return new;
end;
$$;

revoke all on function private.audit_surplus_listing_insert() from public, anon, authenticated;

drop trigger if exists surplus_listings_audit_insert on public.surplus_listings;
create trigger surplus_listings_audit_insert
  after insert on public.surplus_listings
  for each row
  execute function private.audit_surplus_listing_insert();

-- Trigger 2b: Audit claims insert & status / POD geofence transitions (zero PII)
create or replace function private.audit_claim_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_action text;
  v_actor_id uuid;
begin
  if current_setting('panganrescue.suppress_row_audit', true) = 'true' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    perform private.record_audit_log(
      coalesce(auth.uid(), new.recipient_id),
      null,
      'claim.created',
      'claim',
      new.id,
      jsonb_build_object(
        'listing_id', new.listing_id,
        'handover_code', new.handover_code,
        'claimed_portions', new.claimed_portions,
        'status', new.status
      )
    );
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.status is not distinct from old.status
       and new.pod_geofence_verified is not distinct from old.pod_geofence_verified
       and new.courier_id is not distinct from old.courier_id then
      return new;
    end if;

    v_action := case
      when new.status = 'en_route' then 'claim.courier_assigned'
      when new.status = 'picked_up' then 'claim.picked_up'
      when new.status = 'delivered' and new.pod_geofence_verified = true then 'claim.delivered_pod_verified'
      when new.status = 'delivered' then 'claim.delivered'
      when new.status = 'cancelled' then 'claim.cancelled'
      else 'claim.status_updated'
    end;

    v_actor_id := coalesce(auth.uid(), new.courier_id, new.recipient_id);

    perform private.record_audit_log(
      v_actor_id,
      null,
      v_action,
      'claim',
      new.id,
      jsonb_build_object(
        'listing_id', new.listing_id,
        'handover_code', new.handover_code,
        'previous_status', old.status,
        'new_status', new.status,
        'claimed_portions', new.claimed_portions,
        'pod_geofence_verified', new.pod_geofence_verified,
        'pod_distance_m', new.pod_distance_m,
        'has_delivery_photo', (new.delivery_photo_url is not null),
        'courier_assigned', (new.courier_id is not null)
      )
    );
  end if;

  return new;
end;
$$;

revoke all on function private.audit_claim_change() from public, anon, authenticated;

drop trigger if exists claims_audit_change on public.claims;
create trigger claims_audit_change
  after insert or update on public.claims
  for each row
  execute function private.audit_claim_change();

-- Trigger 2c: Audit admin organization verification toggles (zero PII)
create or replace function private.audit_profile_verification_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_setting('panganrescue.suppress_row_audit', true) = 'true' then
    return new;
  end if;

  if new.verified is distinct from old.verified then
    perform private.record_audit_log(
      auth.uid(),
      null,
      'profile.verification_updated',
      'profile',
      new.id,
      jsonb_build_object(
        'previous_verified', old.verified,
        'new_verified', new.verified,
        'target_role', new.role,
        'organization_type', new.organization_type
      )
    );
  end if;

  return new;
end;
$$;

revoke all on function private.audit_profile_verification_update()
  from public, anon, authenticated;

drop trigger if exists profiles_audit_verification_update on public.profiles;
create trigger profiles_audit_verification_update
  after update of verified on public.profiles
  for each row
  execute function private.audit_profile_verification_update();

-- =============================================================================
-- 3. UPGRADE reseed_demo_corridor_listings() TO LOG EVERY EXECUTION IN audit_logs
-- =============================================================================

create or replace function public.reseed_demo_corridor_listings()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_junk_listing_ids uuid[];
  v_cleaned_impact integer := 0;
  v_cleaned_claims integer := 0;
  v_cleaned_listings integer := 0;
  v_expired_stale integer := 0;
  v_reseeded_count integer := 0;
  v_active_count integer := 0;
  v_active_urgent_count integer := 0;

  v_fallback_donor_id uuid;
  v_donor_menteng uuid;
  v_donor_braga uuid;
  v_donor_bsd uuid;
  v_donor_senopati uuid;

  v_seed record;
  v_existing_status text;
  v_existing_safe_until timestamptz;
  v_target_status text;
  v_target_safe_until timestamptz;
  v_has_active_replacement boolean;
  v_result jsonb;
begin
  -- Suppress per-row listing/claim triggers during bulk demo reseed so one clean summary event is logged
  perform set_config('panganrescue.suppress_row_audit', 'true', true);

  -- 1. CLEAN UP INVALID / JUNK TEST DATA
  select array_agg(sl.id)
  into v_junk_listing_ids
  from public.surplus_listings sl
  where sl.id not in (
      'aaaa1111-1111-4111-8111-111111111101'::uuid,
      'aaaa1111-1111-4111-8111-111111111102'::uuid,
      'aaaa1111-1111-4111-8111-111111111103'::uuid,
      'aaaa1111-1111-4111-8111-111111111104'::uuid,
      'aaaa1111-1111-4111-8111-111111111105'::uuid,
      'aaaa1111-1111-4111-8111-111111111106'::uuid,
      'aaaa1111-1111-4111-8111-111111111107'::uuid,
      'aaaa1111-1111-4111-8111-111111111108'::uuid,
      'aaaa1111-1111-4111-8111-111111111109'::uuid,
      'aaaa1111-1111-4111-8111-111111111110'::uuid,
      'aaaa1111-1111-4111-8111-111111111111'::uuid,
      'aaaa1111-1111-4111-8111-111111111112'::uuid
    )
    and (
      char_length(trim(sl.title)) < 4
      or lower(trim(sl.title)) ~ '^(tes+|test+|testing|coba+|uji(\s*coba)?|dummy|asdf+|qwerty|aaa+|xxx+|abc|123+|sample|demo\s*test)([\s_-]*[0-9]+)?$'
    );

  if v_junk_listing_ids is not null and array_length(v_junk_listing_ids, 1) > 0 then
    delete from public.impact_events ie
    using public.claims c
    where ie.claim_id = c.id
      and c.listing_id = any(v_junk_listing_ids);
    get diagnostics v_cleaned_impact = row_count;

    delete from public.claims c
    where c.listing_id = any(v_junk_listing_ids);
    get diagnostics v_cleaned_claims = row_count;

    delete from public.surplus_listings sl
    where sl.id = any(v_junk_listing_ids);
    get diagnostics v_cleaned_listings = row_count;
  end if;

  -- Mark genuinely expired listings consistently as 'expired'
  update public.surplus_listings
  set status = 'expired',
      updated_at = now()
  where status in ('available', 'urgent')
    and safe_until <= now();
  get diagnostics v_expired_stale = row_count;

  -- 2. RESOLVE VERIFIED CORRIDOR DONOR PROFILES
  select p.id
  into v_fallback_donor_id
  from public.profiles p
  where p.role in ('donor', 'admin')
  order by p.verified desc, p.created_at asc
  limit 1;

  if v_fallback_donor_id is null then
    v_result := jsonb_build_object(
      'ok', false,
      'skipped_reason', 'no_donor_profiles',
      'cleaned_junk_listings', v_cleaned_listings,
      'cleaned_junk_claims', v_cleaned_claims,
      'cleaned_junk_impact_events', v_cleaned_impact,
      'expired_stale_listings', v_expired_stale,
      'reseeded_listings', 0,
      'active_listings_count', 0,
      'active_urgent_count', 0,
      'executed_at', now()
    );

    perform private.record_audit_log(
      null,
      'system',
      'system.demo_reseed',
      'corridor_demo',
      null,
      v_result
    );

    return v_result;
  end if;

  select coalesce(
    (select id from public.profiles where id = '11111111-1111-4111-8111-111111111101'::uuid),
    v_fallback_donor_id
  ) into v_donor_menteng;

  select coalesce(
    (select id from public.profiles where id = '11111111-1111-4111-8111-111111111102'::uuid),
    v_fallback_donor_id
  ) into v_donor_braga;

  select coalesce(
    (select id from public.profiles where id = '11111111-1111-4111-8111-111111111103'::uuid),
    v_fallback_donor_id
  ) into v_donor_bsd;

  select coalesce(
    (select id from public.profiles where id = '11111111-1111-4111-8111-111111111104'::uuid),
    v_fallback_donor_id
  ) into v_donor_senopati;

  -- 3. IDEMPOTENTLY REFRESH 8 CORRIDOR LISTINGS (JABODETABEK & BANDUNG)
  for v_seed in
    select *
    from (
      values
        (
          'aaaa1111-1111-4111-8111-111111111101'::uuid,
          v_donor_menteng,
          'Nasi Box Banquet & Ayam Panggang Menteng',
          'prepared_meal',
          'chilled',
          85,
          34.00::numeric(8,2),
          interval '1 hour 50 minutes',
          'Loading Dock B, Hotel Aryaduta Menteng, Jakarta Pusat',
          106.8342::double precision,
          -6.1823::double precision,
          'Terbungkus food-grade box, suhu simpan terjaga 4C. Bebas daging babi.'
        ),
        (
          'aaaa1111-1111-4111-8111-111111111102'::uuid,
          v_donor_braga,
          'Roti Tawar Gandum & Croissant Sore Braga',
          'bakery',
          'ambient',
          64,
          19.20::numeric(8,2),
          interval '1 hour 55 minutes',
          'Pintu Samping Toko Roti Heritage Braga No. 57, Bandung',
          107.6094::double precision,
          -6.9178::double precision,
          'Dipanggang pagi ini. Mengandung gluten dan susu; dikemas dalam dus tertutup.'
        ),
        (
          'aaaa1111-1111-4111-8111-111111111108'::uuid,
          v_donor_senopati,
          'Paket Nasi Uduk & Lauk Hangat Sudirman',
          'prepared_meal',
          'ambient',
          55,
          22.00::numeric(8,2),
          interval '3 hours',
          'Jl. Jenderal Sudirman Kav. 52, Jakarta Selatan',
          106.8095::double precision,
          -6.2241::double precision,
          'Dikemas dalam kotak kertas berlabel waktu masak. Konsumsi segera.'
        ),
        (
          'aaaa1111-1111-4111-8111-111111111109'::uuid,
          v_donor_menteng,
          'Roti Brioche & Sandwich Kemang',
          'bakery',
          'ambient',
          48,
          14.40::numeric(8,2),
          interval '4 hours',
          'Jl. Kemang Raya No. 29, Jakarta Selatan',
          106.8147::double precision,
          -6.2608::double precision,
          'Mengandung susu & gandum. Kemasan plastik food-grade tertutup rapat.'
        ),
        (
          'aaaa1111-1111-4111-8111-111111111103'::uuid,
          v_donor_bsd,
          'Paket Sayur Segar & Buah Potong BSD',
          'produce',
          'chilled',
          120,
          48.00::numeric(8,2),
          interval '4 hours 30 minutes',
          'Area Fresh Dock Pasar Segar BSD City, Tangerang Selatan',
          106.6524::double precision,
          -6.3016::double precision,
          'Pisang cavendish, wortel, dan bayam siap olah dalam krat bersih.'
        ),
        (
          'aaaa1111-1111-4111-8111-111111111110'::uuid,
          v_donor_braga,
          'Paket Bento Sehat & Buah Potong Dago',
          'prepared_meal',
          'chilled',
          72,
          25.20::numeric(8,2),
          interval '5 hours',
          'Jl. Ir. H. Juanda No. 108, Dago, Kota Bandung',
          107.6131::double precision,
          -6.8935::double precision,
          'Disimpan dalam chiller 4C, label jam produksi dan alergen tersedia.'
        ),
        (
          'aaaa1111-1111-4111-8111-111111111104'::uuid,
          v_donor_senopati,
          'Rendang Sapi Beku & Lauk Siap Saji Senopati',
          'protein',
          'frozen',
          70,
          28.00::numeric(8,2),
          interval '6 hours',
          'Jl. Senopati No. 68, Kebayoran Baru, Jakarta Selatan',
          106.8109::double precision,
          -6.2325::double precision,
          'Vakum sealed per 1 kg, simpan beku -18C. Siap panaskan.'
        ),
        (
          'aaaa1111-1111-4111-8111-111111111111'::uuid,
          v_donor_bsd,
          'Susu UHT & Yogurt Dingin Bintaro',
          'dairy',
          'chilled',
          96,
          31.50::numeric(8,2),
          interval '6 hours',
          'Jl. Boulevard Bintaro Jaya Sektor 7, Tangerang Selatan',
          106.7279::double precision,
          -6.2768::double precision,
          'Kemasan pabrik tersegel rapi, rantai dingin terjaga di bawah 5C.'
        )
    ) as t(
      id,
      donor_id,
      title,
      food_category,
      storage_type,
      quantity_portions,
      weight_kg,
      ttl_interval,
      pickup_address,
      lng,
      lat,
      safety_notes
    )
  loop
    v_target_safe_until := now() + v_seed.ttl_interval;
    v_target_status := case
      when v_seed.ttl_interval <= interval '2 hours' then 'urgent'
      else 'available'
    end;

    select sl.status, sl.safe_until
    into v_existing_status, v_existing_safe_until
    from public.surplus_listings sl
    where sl.id = v_seed.id;

    if not found then
      insert into public.surplus_listings (
        id,
        donor_id,
        title,
        food_category,
        storage_type,
        quantity_portions,
        weight_kg,
        safe_until,
        status,
        pickup_address,
        location,
        safety_notes
      ) values (
        v_seed.id,
        v_seed.donor_id,
        v_seed.title,
        v_seed.food_category,
        v_seed.storage_type,
        v_seed.quantity_portions,
        v_seed.weight_kg,
        v_target_safe_until,
        v_target_status,
        v_seed.pickup_address,
        st_setsrid(st_makepoint(v_seed.lng, v_seed.lat), 4326)::geography,
        v_seed.safety_notes
      );
      v_reseeded_count := v_reseeded_count + 1;

    elsif v_existing_status in ('available', 'urgent', 'expired', 'cancelled')
       or (v_existing_status in ('claimed', 'picked_up') and v_existing_safe_until <= now()) then
      update public.claims
      set status = 'cancelled'
      where listing_id = v_seed.id
        and status in ('claimed', 'en_route', 'picked_up');

      update public.surplus_listings
      set donor_id = v_seed.donor_id,
          title = v_seed.title,
          food_category = v_seed.food_category,
          storage_type = v_seed.storage_type,
          quantity_portions = v_seed.quantity_portions,
          weight_kg = v_seed.weight_kg,
          safe_until = v_target_safe_until,
          status = v_target_status,
          pickup_address = v_seed.pickup_address,
          location = st_setsrid(st_makepoint(v_seed.lng, v_seed.lat), 4326)::geography,
          safety_notes = v_seed.safety_notes,
          updated_at = now()
      where id = v_seed.id;
      v_reseeded_count := v_reseeded_count + 1;

    elsif v_existing_status = 'delivered' then
      select exists (
        select 1
        from public.surplus_listings sl
        where sl.title = v_seed.title
          and sl.status in ('available', 'urgent')
          and sl.safe_until > now() + interval '45 minutes'
      ) into v_has_active_replacement;

      if not v_has_active_replacement then
        insert into public.surplus_listings (
          donor_id,
          title,
          food_category,
          storage_type,
          quantity_portions,
          weight_kg,
          safe_until,
          status,
          pickup_address,
          location,
          safety_notes
        ) values (
          v_seed.donor_id,
          v_seed.title,
          v_seed.food_category,
          v_seed.storage_type,
          v_seed.quantity_portions,
          v_seed.weight_kg,
          v_target_safe_until,
          v_target_status,
          v_seed.pickup_address,
          st_setsrid(st_makepoint(v_seed.lng, v_seed.lat), 4326)::geography,
          v_seed.safety_notes
        );
        v_reseeded_count := v_reseeded_count + 1;
      end if;
    end if;
  end loop;

  select
    count(*)::integer,
    count(*) filter (where sl.safe_until <= now() + interval '2 hours')::integer
  into v_active_count, v_active_urgent_count
  from public.surplus_listings sl
  where sl.status in ('available', 'urgent')
    and sl.safe_until > now();

  v_result := jsonb_build_object(
    'ok', true,
    'cleaned_junk_listings', v_cleaned_listings,
    'cleaned_junk_claims', v_cleaned_claims,
    'cleaned_junk_impact_events', v_cleaned_impact,
    'expired_stale_listings', v_expired_stale,
    'reseeded_listings', v_reseeded_count,
    'active_listings_count', v_active_count,
    'active_urgent_count', v_active_urgent_count,
    'executed_at', now()
  );

  perform private.record_audit_log(
    null,
    'system',
    'system.demo_reseed',
    'corridor_demo',
    null,
    v_result
  );

  return v_result;
end;
$$;

revoke all on function public.reseed_demo_corridor_listings() from public, anon, authenticated;
grant execute on function public.reseed_demo_corridor_listings() to service_role;

-- =============================================================================
-- 4. LIVE POSTGIS SYSTEM HEALTH TELEMETRY RPC (ZERO PII, PUBLIC READ-ONLY)
-- =============================================================================

create or replace function public.get_system_health_telemetry()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_probe_point geography(Point, 4326) := st_setsrid(st_makepoint(106.8456, -6.2088), 4326)::geography;
  v_active_count integer := 0;
  v_active_urgent_count integer := 0;
  v_nearby_corridor_count integer := 0;
  v_total_verified_rescues integer := 0;
begin
  select
    count(*)::integer,
    count(*) filter (where sl.safe_until <= now() + interval '2 hours')::integer,
    count(*) filter (where st_dwithin(sl.location, v_probe_point, 150000.0))::integer
  into v_active_count, v_active_urgent_count, v_nearby_corridor_count
  from public.surplus_listings sl
  where sl.status in ('available', 'urgent')
    and sl.safe_until > now();

  select count(*)::integer
  into v_total_verified_rescues
  from public.impact_events;

  return jsonb_build_object(
    'postgis_ready', true,
    'active_listings_count', coalesce(v_active_count, 0),
    'active_urgent_count', coalesce(v_active_urgent_count, 0),
    'nearby_corridor_count', coalesce(v_nearby_corridor_count, 0),
    'total_verified_rescues', coalesce(v_total_verified_rescues, 0),
    'checked_at', now()
  );
end;
$$;

revoke all on function public.get_system_health_telemetry() from public;
grant execute on function public.get_system_health_telemetry() to anon, authenticated;

-- =============================================================================
-- 5. ISOLATED CONCURRENCY LOCK PROBE (PRIVATE SCRATCH TABLE, SERVICE_ROLE ONLY)
--    Demonstrates genuine PostgreSQL SELECT ... FOR UPDATE locking without
--    ever touching production surplus_listings or claims rows.
-- =============================================================================

create table if not exists private.concurrency_simulation_slots (
  run_id uuid primary key,
  status text not null default 'available' check (status in ('available', 'claimed')),
  claimed_by text,
  created_at timestamptz not null default now()
);

create index if not exists concurrency_simulation_slots_created_at_idx
  on private.concurrency_simulation_slots (created_at);

revoke all on private.concurrency_simulation_slots from public, anon, authenticated;

create or replace function public.init_concurrency_sim_slot(
  p_run_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Prune stale scratch slots older than 10 minutes
  delete from private.concurrency_simulation_slots
  where created_at < now() - interval '10 minutes';

  insert into private.concurrency_simulation_slots (run_id, status, claimed_by)
  values (p_run_id, 'available', null)
  on conflict (run_id) do update
  set status = 'available',
      claimed_by = null,
      created_at = now();

  return true;
end;
$$;

revoke all on function public.init_concurrency_sim_slot(uuid) from public, anon, authenticated;
grant execute on function public.init_concurrency_sim_slot(uuid) to service_role;

create or replace function public.attempt_concurrency_sim_claim(
  p_run_id uuid,
  p_actor_label text,
  p_hold_ms integer default 40
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_start timestamptz := clock_timestamp();
  v_after_lock timestamptz;
  v_slot private.concurrency_simulation_slots%rowtype;
  v_lock_wait_ms double precision;
  v_total_ms double precision;
  v_hold_clamped integer := greatest(10, least(coalesce(p_hold_ms, 40), 120));
  v_clean_actor text := left(coalesce(nullif(trim(p_actor_label), ''), 'actor'), 40);
begin
  -- Real PostgreSQL row-level exclusive lock identical to claim_surplus_listing()
  select *
  into v_slot
  from private.concurrency_simulation_slots
  where run_id = p_run_id
  for update;

  v_after_lock := clock_timestamp();
  v_lock_wait_ms := round((extract(epoch from (v_after_lock - v_start)) * 1000.0)::numeric, 2)::double precision;

  if not found then
    v_total_ms := round((extract(epoch from (clock_timestamp() - v_start)) * 1000.0)::numeric, 2)::double precision;
    return jsonb_build_object(
      'acquired', false,
      'http_status', 404,
      'outcome_code', 'SLOT_NOT_FOUND',
      'lock_wait_ms', v_lock_wait_ms,
      'duration_ms', v_total_ms
    );
  end if;

  if v_slot.status <> 'available' then
    v_total_ms := round((extract(epoch from (clock_timestamp() - v_start)) * 1000.0)::numeric, 2)::double precision;
    return jsonb_build_object(
      'acquired', false,
      'http_status', 409,
      'outcome_code', 'DOUBLE_CLAIM_PREVENTED',
      'lock_wait_ms', v_lock_wait_ms,
      'duration_ms', v_total_ms
    );
  end if;

  -- Hold lock briefly so the concurrent contender genuinely blocks on FOR UPDATE
  perform pg_sleep(v_hold_clamped::double precision / 1000.0);

  update private.concurrency_simulation_slots
  set status = 'claimed',
      claimed_by = v_clean_actor
  where run_id = p_run_id;

  v_total_ms := round((extract(epoch from (clock_timestamp() - v_start)) * 1000.0)::numeric, 2)::double precision;

  return jsonb_build_object(
    'acquired', true,
    'http_status', 200,
    'outcome_code', 'LOCK_ACQUIRED',
    'lock_wait_ms', v_lock_wait_ms,
    'duration_ms', v_total_ms
  );
end;
$$;

revoke all on function public.attempt_concurrency_sim_claim(uuid, text, integer)
  from public, anon, authenticated;
grant execute on function public.attempt_concurrency_sim_claim(uuid, text, integer)
  to service_role;

create or replace function public.cleanup_concurrency_sim_slot(
  p_run_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.concurrency_simulation_slots
  where run_id = p_run_id;
  return true;
end;
$$;

revoke all on function public.cleanup_concurrency_sim_slot(uuid) from public, anon, authenticated;
grant execute on function public.cleanup_concurrency_sim_slot(uuid) to service_role;
