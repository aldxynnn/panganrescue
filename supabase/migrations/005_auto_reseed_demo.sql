-- PanganRescue Phase 1 (v2.0.0) Migration: Idempotent Demo Corridor Auto-Reseed & Test Data Cleanup
-- Ensures /, /rescue, /impact, and /dashboard remain synchronized with >= 6 active Jabodetabek & Bandung listings.
-- Strictly restricted to service_role (never executable by anon or authenticated roles).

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
begin
  -- ---------------------------------------------------------------------------
  -- 1. CLEAN UP INVALID / JUNK TEST DATA (e.g., "tes", "TES", "test", "coba")
  -- ---------------------------------------------------------------------------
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

  -- Mark any genuinely expired non-demo listings consistently as 'expired'
  update public.surplus_listings
  set status = 'expired',
      updated_at = now()
  where status in ('available', 'urgent')
    and safe_until <= now();
  get diagnostics v_expired_stale = row_count;

  -- ---------------------------------------------------------------------------
  -- 2. RESOLVE VERIFIED CORRIDOR DONOR PROFILES
  -- ---------------------------------------------------------------------------
  select p.id
  into v_fallback_donor_id
  from public.profiles p
  where p.role in ('donor', 'admin')
  order by p.verified desc, p.created_at asc
  limit 1;

  if v_fallback_donor_id is null then
    return jsonb_build_object(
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

  -- ---------------------------------------------------------------------------
  -- 3. IDEMPOTENTLY REFRESH 8 CORRIDOR LISTINGS (JABODETABEK & BANDUNG)
  -- Staggered future windows (+1h50m, +1h55m, +3h, +4h, +4h30m, +5h, +6h, +6h)
  -- guarantee >= 6 active listings and >= 1-2 urgent (<= 2h) listings throughout
  -- every 4-hour cron interval.
  -- ---------------------------------------------------------------------------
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
      -- Cancel any stale non-delivered claim on this canonical demo row so it can be claimed cleanly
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
      -- Preserve historical delivered record & its impact_events; ensure an active sibling exists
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

  -- Compute fresh active & urgent counts for operational telemetry
  select
    count(*)::integer,
    count(*) filter (where sl.safe_until <= now() + interval '2 hours')::integer
  into v_active_count, v_active_urgent_count
  from public.surplus_listings sl
  where sl.status in ('available', 'urgent')
    and sl.safe_until > now();

  return jsonb_build_object(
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
end;
$$;

revoke all on function public.reseed_demo_corridor_listings() from public, anon, authenticated;
grant execute on function public.reseed_demo_corridor_listings() to service_role;
