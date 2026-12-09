-- PanganRescue Phase 1 (v2.0.0) Migration: Persist PostGIS Location on User Signup
-- Safely parses latitude & longitude from auth.users.raw_user_meta_data during registration
-- so new donor/recipient/courier profiles immediately store accurate geography(Point, 4326).

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_raw_role text := coalesce(new.raw_user_meta_data ->> 'role', 'recipient');
  v_raw_org_type text := coalesce(new.raw_user_meta_data ->> 'organization_type', 'individual');
  v_safe_role text;
  v_safe_org_type text;
  v_full_name text;
  v_raw_lat text := nullif(trim(coalesce(new.raw_user_meta_data ->> 'latitude', '')), '');
  v_raw_lng text := nullif(trim(coalesce(new.raw_user_meta_data ->> 'longitude', '')), '');
  v_lat double precision;
  v_lng double precision;
  v_location geography(Point, 4326) := null;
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

  if v_raw_lat is not null
     and v_raw_lng is not null
     and v_raw_lat ~ '^[-+]?[0-9]+(\.[0-9]+)?$'
     and v_raw_lng ~ '^[-+]?[0-9]+(\.[0-9]+)?$' then
    v_lat := v_raw_lat::double precision;
    v_lng := v_raw_lng::double precision;
    if v_lat between -90 and 90 and v_lng between -180 and 180 then
      v_location := st_setsrid(st_makepoint(v_lng, v_lat), 4326)::geography;
    end if;
  end if;

  insert into public.profiles (
    id,
    full_name,
    organization_name,
    organization_type,
    role,
    phone,
    verified,
    location,
    address
  ) values (
    new.id,
    v_full_name,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'organization_name', '')), ''),
    v_safe_org_type,
    v_safe_role,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'phone', '')), ''),
    false,
    v_location,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'address', '')), '')
  )
  on conflict (id) do nothing;

  return new;
end;
$$;
