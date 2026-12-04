-- PanganRescue Phase 3 Migration: PostGIS Radius Matching RPC, Public Impact RPC & Realtime
-- Strictly follows least-privilege RLS, explicit search_path, and zero PII exposure on public endpoints.

-- =============================================================================
-- 1. POSTGIS RADIUS MATCHING RPC (SECURITY INVOKER — OBEYS RLS)
-- =============================================================================

create or replace function public.find_nearby_surplus_listings(
  p_lat double precision,
  p_lng double precision,
  p_radius_km double precision default 15,
  p_storage_type text default null,
  p_food_category text default null
)
returns table (
  id uuid,
  donor_id uuid,
  title text,
  food_category text,
  storage_type text,
  quantity_portions integer,
  weight_kg numeric(8, 2),
  safe_until timestamptz,
  status text,
  pickup_address text,
  image_url text,
  safety_notes text,
  created_at timestamptz,
  updated_at timestamptz,
  latitude double precision,
  longitude double precision,
  distance_km double precision
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with origin as (
    select st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography as geog
  ),
  bounded as (
    select greatest(1.0, least(coalesce(p_radius_km, 15.0), 250.0)) * 1000.0 as radius_m
  )
  select
    sl.id,
    sl.donor_id,
    sl.title,
    sl.food_category,
    sl.storage_type,
    sl.quantity_portions,
    sl.weight_kg,
    sl.safe_until,
    sl.status,
    sl.pickup_address,
    sl.image_url,
    sl.safety_notes,
    sl.created_at,
    sl.updated_at,
    st_y(sl.location::geometry) as latitude,
    st_x(sl.location::geometry) as longitude,
    round((st_distance(sl.location, origin.geog) / 1000.0)::numeric, 2)::double precision as distance_km
  from public.surplus_listings sl
  cross join origin
  cross join bounded
  where sl.status in ('available', 'urgent')
    and sl.safe_until > now()
    and (p_storage_type is null or sl.storage_type = p_storage_type)
    and (p_food_category is null or sl.food_category = p_food_category)
    and st_dwithin(sl.location, origin.geog, bounded.radius_m)
  order by
    (sl.safe_until <= now() + interval '2 hours') desc,
    st_distance(sl.location, origin.geog) asc,
    sl.safe_until asc
  limit 100;
$$;

revoke all on function public.find_nearby_surplus_listings(
  double precision,
  double precision,
  double precision,
  text,
  text
) from public;
grant execute on function public.find_nearby_surplus_listings(
  double precision,
  double precision,
  double precision,
  text,
  text
) to anon, authenticated;

-- =============================================================================
-- 2. PUBLIC AGGREGATE IMPACT SUMMARY RPC (SECURITY DEFINER — ZERO PII)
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
      c.id,
      coalesce(
        nullif(trim(p.organization_name), ''),
        case p.organization_type
          when 'street_outreach' then 'Community Street Outreach'
          when 'orphanage' then 'Partner Orphanage'
          when 'food_bank' then 'Community Food Bank'
          else 'Verified Community Partner'
        end
      ) as organization_name,
      p.organization_type,
      coalesce(
        nullif(
          trim(
            regexp_replace(
              coalesce(p.address, sl.pickup_address, 'Indonesia'),
              '^.*,',
              ''
            )
          ),
          ''
        ),
        'Indonesia'
      ) as area,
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

-- =============================================================================
-- 3. SUPABASE REALTIME PUBLICATION FOR LIVE LISTINGS & CLAIMS
-- =============================================================================

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'surplus_listings'
    ) then
      alter publication supabase_realtime add table public.surplus_listings;
    end if;

    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'claims'
    ) then
      alter publication supabase_realtime add table public.claims;
    end if;
  end if;
end;
$$;
