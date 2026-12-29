-- Keep system reference data out of the PostgREST API on installations
-- where Supabase owns PostGIS in public. Application queries still use PostGIS.
create or replace function public.guard_postgis_reference_data()
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $guard$
begin
  if btrim(current_setting('request.path', true), '/') = 'spatial_ref_sys' then
    raise insufficient_privilege using message = 'Reference data is not an API resource';
  end if;
end;
$guard$;

revoke all on function public.guard_postgis_reference_data() from public;
grant execute on function public.guard_postgis_reference_data() to anon, authenticated, service_role;

do $install$
begin
  if to_regclass('public.spatial_ref_sys') is not null then
    -- Never silently replace a hook installed by an operator.
    if exists (
      select 1 from pg_db_role_setting s
      cross join lateral unnest(s.setconfig) as setting(value)
      where s.setrole in (0, 'authenticator'::regrole::oid)
        and setting.value like 'pgrst.db_pre_request=%'
        and setting.value not in ('pgrst.db_pre_request=', 'pgrst.db_pre_request=public.guard_postgis_reference_data')
    ) then
      raise exception 'An existing PostgREST hook needs to be composed with guard_postgis_reference_data';
    end if;
    alter role authenticator set pgrst.db_pre_request = 'public.guard_postgis_reference_data';
  end if;
end;
$install$;

alter function public.set_updated_at() set search_path = '';
revoke execute on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.handle_new_user() to supabase_auth_admin;

-- Preserve the three fixed receipts in seed.sql as history, but do not
-- include them in public totals, trends, categories or recent deliveries.
create or replace function public.get_public_impact_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_sample_ids constant uuid[] := array[
    'cccc1111-1111-4111-8111-111111111105'::uuid,
    'cccc1111-1111-4111-8111-111111111106'::uuid,
    'cccc1111-1111-4111-8111-111111111107'::uuid
  ];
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
  from public.impact_events ie
  where ie.id <> all(v_sample_ids);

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
    where ie.id <> all(v_sample_ids)
      and ie.recorded_at >= date_trunc('day', now() at time zone 'UTC') - interval '13 days'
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
    where ie.id <> all(v_sample_ids)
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
    where ie.id <> all(v_sample_ids)
      and c.status = 'delivered'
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

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
