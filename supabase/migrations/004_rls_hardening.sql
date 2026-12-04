-- PanganRescue Phase 4 Security Hardening Migration
-- Fixes RLS policy recursion, restricts direct claims/listings mutations,
-- scopes profile PII reads to claim counterparties, and guarantees zero PII
-- in the public impact summary RPC.

-- =============================================================================
-- 1. BREAK RLS RECURSION BETWEEN claims AND surplus_listings
-- =============================================================================

create or replace function private.is_listing_donor(p_listing_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.surplus_listings sl
    where sl.id = p_listing_id
      and sl.donor_id = (select auth.uid())
  );
$$;

revoke all on function private.is_listing_donor(uuid) from public, anon;
grant execute on function private.is_listing_donor(uuid) to authenticated;

create or replace function private.is_listing_claim_participant(p_listing_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.claims c
    where c.listing_id = p_listing_id
      and (
        c.recipient_id = (select auth.uid())
        or c.courier_id = (select auth.uid())
        or (
          private.current_user_role() = 'courier'
          and c.courier_id is null
          and c.status = 'claimed'
        )
      )
  );
$$;

revoke all on function private.is_listing_claim_participant(uuid) from public, anon;
grant execute on function private.is_listing_claim_participant(uuid) to authenticated;

drop policy if exists "claims_participant_select" on public.claims;
create policy "claims_participant_select"
  on public.claims
  for select
  to authenticated
  using (
    recipient_id = (select auth.uid())
    or courier_id = (select auth.uid())
    or private.is_listing_donor(claims.listing_id)
    or (
      (select private.current_user_role()) = 'courier'
      and courier_id is null
      and status = 'claimed'
    )
  );

drop policy if exists "surplus_listings_claim_participant_select" on public.surplus_listings;
create policy "surplus_listings_claim_participant_select"
  on public.surplus_listings
  for select
  to authenticated
  using (private.is_listing_claim_participant(surplus_listings.id));

-- =============================================================================
-- 2. ELIMINATE DIRECT claims MUTATION BYPASSES (FORCE SECURITY DEFINER RPCs)
-- =============================================================================

revoke insert, update on public.claims from authenticated;

drop policy if exists "claims_admin_insert" on public.claims;
drop policy if exists "claims_recipient_update_own" on public.claims;
drop policy if exists "claims_courier_update_assigned_or_accept" on public.claims;

-- =============================================================================
-- 3. ENFORCE LISTING STATE MACHINE & EXPIRY LOCK ON DIRECT WRITES
-- =============================================================================

drop policy if exists "surplus_listings_donor_insert" on public.surplus_listings;
create policy "surplus_listings_donor_insert"
  on public.surplus_listings
  for insert
  to authenticated
  with check (
    (select auth.uid()) = donor_id
    and (select private.current_user_role()) in ('donor', 'admin')
    and status in ('available', 'urgent')
    and safe_until > now()
  );

create or replace function private.guard_surplus_listing_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_role text;
begin
  -- SECURITY DEFINER RPCs and migrations execute as owner, not 'authenticated'
  if current_user <> 'authenticated' then
    return new;
  end if;

  v_role := private.current_user_role();

  if v_role = 'admin' then
    return new;
  end if;

  if new.donor_id is distinct from old.donor_id then
    raise exception 'Cannot transfer listing ownership' using errcode = '42501';
  end if;

  if old.status in ('picked_up', 'delivered', 'expired', 'cancelled') then
    raise exception 'Closed or expired listings cannot be modified' using errcode = 'P0001';
  end if;

  if old.status = 'claimed' then
    if new.status is distinct from old.status
       or new.safe_until is distinct from old.safe_until
       or new.quantity_portions is distinct from old.quantity_portions
       or new.weight_kg is distinct from old.weight_kg
       or new.storage_type is distinct from old.storage_type then
      raise exception 'Claimed listings cannot have status, expiry, quantity, weight, or storage modified'
        using errcode = 'P0001';
    end if;
    return new;
  end if;

  if old.safe_until <= now() then
    if new.status in ('expired', 'cancelled')
       and new.safe_until = old.safe_until then
      return new;
    end if;
    raise exception 'Expired listings cannot be revived or extended' using errcode = 'P0001';
  end if;

  if old.status in ('available', 'urgent') then
    if new.status not in ('available', 'urgent', 'cancelled') then
      raise exception 'Invalid direct listing status transition' using errcode = 'P0001';
    end if;
    if new.status in ('available', 'urgent') then
      if new.safe_until <= now() or new.safe_until > now() + interval '30 days' then
        raise exception 'Safe-until deadline must be in the future and within 30 days'
          using errcode = '22023';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists surplus_listings_guard_update on public.surplus_listings;
create trigger surplus_listings_guard_update
  before update on public.surplus_listings
  for each row
  execute function private.guard_surplus_listing_update();

revoke all on function private.guard_surplus_listing_update() from public, anon;
grant execute on function private.guard_surplus_listing_update() to authenticated;

-- =============================================================================
-- 4. RESTRICT CROSS-USER PII READS ON profiles + SAFE DIRECTORY RPC
-- =============================================================================

create or replace function private.shares_claim_with(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.claims c
    join public.surplus_listings sl on sl.id = c.listing_id
    where (
      (
        (select auth.uid()) in (c.recipient_id, c.courier_id, sl.donor_id)
        and p_profile_id in (c.recipient_id, c.courier_id, sl.donor_id)
      )
      or (
        private.current_user_role() = 'courier'
        and c.courier_id is null
        and c.status = 'claimed'
        and p_profile_id in (c.recipient_id, sl.donor_id)
      )
    )
  );
$$;

revoke all on function private.shares_claim_with(uuid) from public, anon;
grant execute on function private.shares_claim_with(uuid) to authenticated;

drop policy if exists "profiles_authenticated_select" on public.profiles;
drop policy if exists "profiles_scoped_select" on public.profiles;
create policy "profiles_scoped_select"
  on public.profiles
  for select
  to authenticated
  using (
    (select auth.uid()) = id
    or (select private.current_user_role()) = 'admin'
    or private.shares_claim_with(id)
  );

create or replace function public.get_profile_directory(p_ids uuid[])
returns table (
  id uuid,
  full_name text,
  organization_name text,
  organization_type text,
  role text,
  verified boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    p.full_name,
    p.organization_name,
    p.organization_type,
    p.role,
    p.verified
  from public.profiles p
  where p.id = any(coalesce(p_ids, array[]::uuid[]));
$$;

revoke all on function public.get_profile_directory(uuid[]) from public, anon;
grant execute on function public.get_profile_directory(uuid[]) to authenticated;

-- =============================================================================
-- 5. HARDEN get_public_impact_summary() FOR STRICT ZERO-PII EXPOSURE
-- =============================================================================

create or replace function public.get_public_impact_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_totals jsonb;
  v_daily_trend jsonb;
  v_category_breakdown jsonb;
  v_recent_rescues jsonb;
begin
  select jsonb_build_object(
    'total_weight_kg', coalesce(round(sum(ie.weight_kg)::numeric, 2), 0)::double precision,
    'total_portions', coalesce(sum(ie.portions), 0)::integer,
    'total_co2_saved_kg', coalesce(round(sum(ie.co2_saved_kg)::numeric, 2), 0)::double precision,
    'total_rescues', count(ie.id)::integer,
    -- Count all claimable listings inside the effective urgent window (<= 2h remaining),
    -- regardless of whether the row status is still stamped 'available' or 'urgent'.
    'active_urgent_count', (
      select count(*)::integer
      from public.surplus_listings sl
      where sl.status in ('available', 'urgent')
        and sl.safe_until > now()
        and sl.safe_until <= now() + interval '2 hours'
    )
  )
  into v_totals
  from public.impact_events ie;

  with day_series as (
    select generate_series(
      date_trunc('day', now() at time zone 'UTC') - interval '13 days',
      date_trunc('day', now() at time zone 'UTC'),
      interval '1 day'
    ) as day_utc
  ),
  daily_agg as (
    select
      date_trunc('day', ie.recorded_at at time zone 'UTC') as day_utc,
      round(sum(ie.weight_kg)::numeric, 2)::double precision as weight_kg,
      sum(ie.portions)::integer as portions,
      round(sum(ie.co2_saved_kg)::numeric, 2)::double precision as co2_saved_kg,
      count(ie.id)::integer as rescues
    from public.impact_events ie
    where ie.recorded_at >= date_trunc('day', now() at time zone 'UTC') - interval '13 days'
    group by 1
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'date', to_char(ds.day_utc, 'YYYY-MM-DD'),
        'weight_kg', coalesce(da.weight_kg, 0),
        'portions', coalesce(da.portions, 0),
        'co2_saved_kg', coalesce(da.co2_saved_kg, 0),
        'rescues', coalesce(da.rescues, 0)
      )
      order by ds.day_utc asc
    ),
    '[]'::jsonb
  )
  into v_daily_trend
  from day_series ds
  left join daily_agg da on da.day_utc = ds.day_utc;

  with category_agg as (
    select
      sl.food_category,
      round(sum(ie.weight_kg)::numeric, 2)::double precision as weight_kg,
      sum(ie.portions)::integer as portions,
      round(sum(ie.co2_saved_kg)::numeric, 2)::double precision as co2_saved_kg,
      count(ie.id)::integer as rescues
    from public.impact_events ie
    join public.claims c on c.id = ie.claim_id
    join public.surplus_listings sl on sl.id = c.listing_id
    group by sl.food_category
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'food_category', ca.food_category,
        'weight_kg', ca.weight_kg,
        'portions', ca.portions,
        'co2_saved_kg', ca.co2_saved_kg,
        'rescues', ca.rescues
      )
      order by ca.weight_kg desc, ca.portions desc
    ),
    '[]'::jsonb
  )
  into v_category_breakdown
  from category_agg ca;

  with recent_rows as (
    select
      ie.id,
      case
        when p.organization_type = 'individual' then 'Community Volunteer Partner'
        else coalesce(
          nullif(trim(p.organization_name), ''),
          case p.organization_type
            when 'street_outreach' then 'Community Street Outreach'
            when 'orphanage' then 'Partner Orphanage'
            when 'food_bank' then 'Community Food Bank'
            else 'Verified Community Partner'
          end
        )
      end as organization_name,
      p.organization_type,
      case
        when position(',' in coalesce(p.address, sl.pickup_address, '')) > 0 then
          coalesce(
            nullif(
              trim(
                regexp_replace(
                  coalesce(p.address, sl.pickup_address),
                  '^.*,',
                  ''
                )
              ),
              ''
            ),
            'Indonesia'
          )
        else 'Indonesia'
      end as area,
      sl.food_category,
      ie.portions::integer as portions,
      round(ie.weight_kg::numeric, 2)::double precision as weight_kg,
      round(ie.co2_saved_kg::numeric, 2)::double precision as co2_saved_kg,
      coalesce(c.delivered_at, ie.recorded_at) as delivered_at
    from public.impact_events ie
    join public.claims c on c.id = ie.claim_id
    join public.surplus_listings sl on sl.id = c.listing_id
    join public.profiles p on p.id = c.recipient_id
    where c.status = 'delivered'
    order by coalesce(c.delivered_at, ie.recorded_at) desc
    limit 8
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', rr.id,
        'organization_name', rr.organization_name,
        'organization_type', rr.organization_type,
        'area', rr.area,
        'food_category', rr.food_category,
        'portions', rr.portions,
        'weight_kg', rr.weight_kg,
        'co2_saved_kg', rr.co2_saved_kg,
        'delivered_at', rr.delivered_at
      )
      order by rr.delivered_at desc
    ),
    '[]'::jsonb
  )
  into v_recent_rescues
  from recent_rows rr;

  return jsonb_build_object(
    'totals', coalesce(v_totals, jsonb_build_object(
      'total_weight_kg', 0,
      'total_portions', 0,
      'total_co2_saved_kg', 0,
      'total_rescues', 0,
      'active_urgent_count', 0
    )),
    'daily_trend', coalesce(v_daily_trend, '[]'::jsonb),
    'category_breakdown', coalesce(v_category_breakdown, '[]'::jsonb),
    'recent_rescues', coalesce(v_recent_rescues, '[]'::jsonb)
  );
end;
$$;

revoke all on function public.get_public_impact_summary() from public;
grant execute on function public.get_public_impact_summary() to anon, authenticated;
