-- Run against a seeded, local Supabase database with psql -v ON_ERROR_STOP=1.
-- The transaction is rolled back even when all the assertions pass.
begin;
do $$
declare
  original public.surplus_listings%rowtype;
  reserved public.surplus_listings%rowtype;
  balance public.surplus_listings%rowtype;
  recipient uuid;
  first_claim public.claims%rowtype;
  second_claim public.claims%rowtype;
  rejected boolean := false;
begin
  if has_function_privilege('anon', 'public.claim_surplus_listing(uuid,integer)', 'execute')
     or not has_function_privilege('authenticated', 'public.claim_surplus_listing(uuid,integer)', 'execute') then
    raise exception 'Claim RPC requires an authenticated session';
  end if;
  select id into strict recipient from public.profiles where role = 'recipient' limit 1;
  insert into public.surplus_listings (
    donor_id,title,food_category,storage_type,quantity_portions,weight_kg,
    safe_until,pickup_address,location,safety_notes
  ) values (
    (select id from public.profiles where role='donor' limit 1),
    'Regression ' || gen_random_uuid(), 'prepared_meal','chilled',36,9.01,
    now() + interval '3 hours','Dapur Menteng',
    'SRID=4326;POINT(106.834 -6.182)','Keep chilled'
  ) returning * into original;
  perform set_config('request.jwt.claim.sub', original.donor_id::text, true);
  begin
    perform public.claim_surplus_listing(original.id, 1);
    raise exception 'Donors must not claim a batch';
  exception when insufficient_privilege then
    null;
  end;
  perform set_config('request.jwt.claim.sub',recipient::text,true);
  begin
    perform public.claim_surplus_listing(original.id, 37);
    raise exception 'Excessive portion request accepted';
  exception when invalid_parameter_value then
    null;
  end;
  select * into first_claim from public.claim_surplus_listing(original.id,12);
  select * into strict reserved from public.surplus_listings where id=original.id;
  select * into strict balance from public.surplus_listings where title=original.title and id<>original.id;
  if reserved.status <> 'claimed' or reserved.quantity_portions <> 12 or
      first_claim.claimed_portions <> 12 or balance.quantity_portions <> 24 or
      balance.status <> 'available' or reserved.weight_kg <> 3.00 or balance.weight_kg <> 6.01 or
      balance.safe_until <> original.safe_until or balance.donor_id <> original.donor_id or
      balance.safety_notes is distinct from original.safety_notes or
      balance.location::text <> original.location::text then
    raise exception 'Partial claim changed quantities or lost pickup details';
  end if;

  begin
    perform public.claim_surplus_listing(original.id,12);
  exception when sqlstate 'P0001' then
    rejected := true;
  end;
  if not rejected then
    raise exception 'A stale listing ID must not reserve the remaining food';
  end if;
  select * into second_claim from public.claim_surplus_listing(balance.id,24);
  if first_claim.id=second_claim.id or first_claim.handover_code=second_claim.handover_code
      or (select count(*) from public.surplus_listings where title=original.title)<>2 then
    raise exception 'The remaining batch needs exactly one new handover';
  end if;
end;
$$;
rollback;
