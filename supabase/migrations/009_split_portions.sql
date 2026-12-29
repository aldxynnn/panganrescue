-- Reserve the original listing and publish any balance under a fresh ID.
-- Each batch retains its own exclusive lock, proof of delivery and impact.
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
  v_claim_weight numeric(8,2);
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

  v_claim_weight := v_listing.weight_kg;
  if p_portions < v_listing.quantity_portions then
    if v_listing.weight_kg < 0.02 then
      raise exception 'Weight too small to split. Please claim all portions.' using errcode = '22023';
    end if;
    v_claim_weight := greatest(0.01, least(v_listing.weight_kg - 0.01,
        round(v_listing.weight_kg * p_portions / v_listing.quantity_portions, 2)));
    insert into public.surplus_listings (
      donor_id, title, food_category, storage_type, quantity_portions, weight_kg,
      safe_until, status, pickup_address, location, image_url, safety_notes
    ) values (
      v_listing.donor_id, v_listing.title, v_listing.food_category, v_listing.storage_type,
      v_listing.quantity_portions - p_portions, v_listing.weight_kg - v_claim_weight,
      v_listing.safe_until, v_listing.status, v_listing.pickup_address, v_listing.location,
      v_listing.image_url, v_listing.safety_notes
    );
  end if;

  update public.surplus_listings
  set status = 'claimed',
      weight_kg = v_claim_weight,
      quantity_portions = p_portions,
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
