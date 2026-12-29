-- Verify on a migrated test database. No profile or receipt survives this test.
begin;
do $test$
declare summary jsonb;
begin
  perform set_config('request.path','/spatial_ref_sys',true);
  begin
    perform public.guard_postgis_reference_data();
    raise exception 'Expected the reference resource to be unavailable';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.path','/rpc/get_public_impact_summary',true);
  perform public.guard_postgis_reference_data();
  summary := public.get_public_impact_summary();
  if (public.get_system_health_telemetry() ->> 'total_verified_rescues')::int
    is distinct from (summary #>> '{totals,total_rescues}')::int then
    raise exception 'Inconsistent delivery counts';
  end if;
  if (summary #>> '{totals,total_rescues}')::int <> (
    select count(*) from public.impact_events where id not in (
    'cccc1111-1111-4111-8111-111111111105',
    'cccc1111-1111-4111-8111-111111111106',
    'cccc1111-1111-4111-8111-111111111107'))
  then raise exception 'Incorrect public impact total'; end if;
end;
$test$;
do $signup$
declare
  sample_user uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, raw_user_meta_data)
    values (sample_user, sample_user::text || '@example.invalid',
      '{"role":"donor","full_name":"Signup check","organization_type":"hotel"}'::jsonb);
  if not exists (select from public.profiles where id=sample_user and role='donor' and verified=false) then
    raise exception 'New account did not create an unverified donor profile';
  end if;
end;
$signup$;
rollback;
