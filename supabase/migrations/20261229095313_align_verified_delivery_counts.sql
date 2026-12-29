-- Keep the health probe lightweight and exclude the same demo receipts as the public report.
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
  from public.impact_events
  where id not in (
    'cccc1111-1111-4111-8111-111111111105'::uuid,
    'cccc1111-1111-4111-8111-111111111106'::uuid,
    'cccc1111-1111-4111-8111-111111111107'::uuid
  );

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
