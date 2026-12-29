-- PanganRescue Realistic Indonesian Seed Dataset (Jakarta / Tangerang / Bandung)
-- Use only with an isolated demo database. Existing users keep their passwords.
-- Set panganrescue.demo_password in this session to opt into shared demo logins.

begin;

-- Without an explicit demo password, each new account gets an independent random password.
create or replace function pg_temp.demo_password_hash()
returns text language sql volatile as $hash$
  select crypt(
    coalesce(nullif(current_setting('panganrescue.demo_password', true), ''), encode(gen_random_bytes(24), 'hex')),
    gen_salt('bf')
  );
$hash$;

-- =============================================================================
-- 1. SEED AUTH USERS (required by profiles.id FK -> auth.users.id)
-- =============================================================================

insert into auth.users (
  id,
  instance_id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  confirmation_token,
  recovery_token,
  email_change_token_new,
  email_change,
  email_change_token_current,
  phone_change,
  phone_change_token,
  reauthentication_token,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
) values
  -- Donors
  (
    '11111111-1111-4111-8111-111111111101',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'kitchen@aryadutamenteng.example.id',
    pg_temp.demo_password_hash(),
    now(),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Chef Hendra Wijaya","organization_name":"Hotel Aryaduta Menteng","organization_type":"hotel","role":"donor"}'::jsonb,
    now() - interval '14 days',
    now()
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'ops@bragapermai.example.id',
    pg_temp.demo_password_hash(),
    now(),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Siti Nurhaliza","organization_name":"Toko Roti Heritage Braga","organization_type":"bakery","role":"donor"}'::jsonb,
    now() - interval '12 days',
    now()
  ),
  (
    '11111111-1111-4111-8111-111111111103',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'fresh@pasarsegarbsd.example.id',
    pg_temp.demo_password_hash(),
    now(),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Agus Setiawan","organization_name":"Pasar Segar BSD City","organization_type":"supermarket","role":"donor"}'::jsonb,
    now() - interval '10 days',
    now()
  ),
  (
    '11111111-1111-4111-8111-111111111104',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'dapur@senopatikatering.example.id',
    pg_temp.demo_password_hash(),
    now(),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Maya Puspita","organization_name":"Dapur Nusantara Senopati","organization_type":"restaurant","role":"donor"}'::jsonb,
    now() - interval '8 days',
    now()
  ),
  -- Recipients (Street Outreach, Orphanage, Food Bank)
  (
    '22222222-2222-4222-8222-222222222201',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'koordinator@nasimalamjakarta.example.id',
    pg_temp.demo_password_hash(),
    now(),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Dimas Prasetyo","organization_name":"Komunitas Relawan Nasi Malam Dukuh Atas","organization_type":"street_outreach","role":"recipient"}'::jsonb,
    now() - interval '14 days',
    now()
  ),
  (
    '22222222-2222-4222-8222-222222222202',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'tim@pedulialunalunbandung.example.id',
    pg_temp.demo_password_hash(),
    now(),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Nadia Kusuma","organization_name":"Relawan Jalanan Braga-Alun-Alun","organization_type":"street_outreach","role":"recipient"}'::jsonb,
    now() - interval '11 days',
    now()
  ),
  (
    '22222222-2222-4222-8222-222222222203',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'pengurus@pantikasihbunda.example.id',
    pg_temp.demo_password_hash(),
    now(),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Ibu Ratna Sari","organization_name":"Panti Asuhan Kasih Bunda","organization_type":"orphanage","role":"recipient"}'::jsonb,
    now() - interval '9 days',
    now()
  ),
  (
    '22222222-2222-4222-8222-222222222204',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'distribusi@bankpangancisadane.example.id',
    pg_temp.demo_password_hash(),
    now(),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Farhan Hakim","organization_name":"Bank Pangan Cisadane","organization_type":"food_bank","role":"recipient"}'::jsonb,
    now() - interval '9 days',
    now()
  ),
  -- Volunteer Couriers & Admin
  (
    '33333333-3333-4333-8333-333333333301',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'rizky.courier@panganrescue.example.id',
    pg_temp.demo_password_hash(),
    now(),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Rizky Pratama","organization_name":"Relawan Kurir Jabodetabek","organization_type":"individual","role":"courier"}'::jsonb,
    now() - interval '13 days',
    now()
  ),
  (
    '33333333-3333-4333-8333-333333333302',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'dina.courier@panganrescue.example.id',
    pg_temp.demo_password_hash(),
    now(),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Dina Kartika","organization_name":"Relawan Kurir Bandung","organization_type":"individual","role":"courier"}'::jsonb,
    now() - interval '10 days',
    now()
  ),
  (
    '44444444-4444-4444-8444-444444444401',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'ops.admin@panganrescue.example.id',
    pg_temp.demo_password_hash(),
    now(),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Budi Santoso","organization_name":"PanganRescue Operations","organization_type":"food_bank","role":"recipient"}'::jsonb,
    now() - interval '30 days',
    now()
  )
on conflict (id) do update set
  confirmation_token = coalesce(auth.users.confirmation_token, ''),
  recovery_token = coalesce(auth.users.recovery_token, ''),
  email_change_token_new = coalesce(auth.users.email_change_token_new, ''),
  email_change = coalesce(auth.users.email_change, ''),
  email_change_token_current = coalesce(auth.users.email_change_token_current, ''),
  phone_change = coalesce(auth.users.phone_change, ''),
  phone_change_token = coalesce(auth.users.phone_change_token, ''),
  reauthentication_token = coalesce(auth.users.reauthentication_token, '');

-- =============================================================================
-- 2. VERIFIED PROFILES WITH POSTGIS COORDINATES (JAKARTA, TANGERANG, BANDUNG)
-- =============================================================================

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
) values
  (
    '11111111-1111-4111-8111-111111111101',
    'Chef Hendra Wijaya',
    'Hotel Aryaduta Menteng',
    'hotel',
    'donor',
    '+628111900101',
    true,
    st_geogfromtext('SRID=4326;POINT(106.8342 -6.1823)'),
    'Jl. Prajurit KKO Usman dan Harun No. 44-48, Menteng, Jakarta Pusat'
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    'Siti Nurhaliza',
    'Toko Roti Heritage Braga',
    'bakery',
    'donor',
    '+628122400202',
    true,
    st_geogfromtext('SRID=4326;POINT(107.6094 -6.9178)'),
    'Jl. Braga No. 57, Sumur Bandung, Kota Bandung'
  ),
  (
    '11111111-1111-4111-8111-111111111103',
    'Agus Setiawan',
    'Pasar Segar BSD City',
    'supermarket',
    'donor',
    '+628138100303',
    true,
    st_geogfromtext('SRID=4326;POINT(106.6524 -6.3016)'),
    'Jl. Letnan Sutopo Sektor 1.2, BSD City, Tangerang Selatan'
  ),
  (
    '11111111-1111-4111-8111-111111111104',
    'Maya Puspita',
    'Dapur Nusantara Senopati',
    'restaurant',
    'donor',
    '+628119700404',
    true,
    st_geogfromtext('SRID=4326;POINT(106.8109 -6.2325)'),
    'Jl. Senopati No. 68, Kebayoran Baru, Jakarta Selatan'
  ),
  (
    '22222222-2222-4222-8222-222222222201',
    'Dimas Prasetyo',
    'Komunitas Relawan Nasi Malam Dukuh Atas',
    'street_outreach',
    'recipient',
    '+628151100501',
    true,
    st_geogfromtext('SRID=4326;POINT(106.8231 -6.2008)'),
    'Posko Stasiun Sudirman / Dukuh Atas, Tanah Abang, Jakarta Pusat'
  ),
  (
    '22222222-2222-4222-8222-222222222202',
    'Nadia Kusuma',
    'Relawan Jalanan Braga-Alun-Alun',
    'street_outreach',
    'recipient',
    '+628172200502',
    true,
    st_geogfromtext('SRID=4326;POINT(107.6068 -6.9218)'),
    'Posko Alun-Alun Regol, Kota Bandung'
  ),
  (
    '22222222-2222-4222-8222-222222222203',
    'Ibu Ratna Sari',
    'Panti Asuhan Kasih Bunda',
    'orphanage',
    'recipient',
    '+628182200503',
    true,
    st_geogfromtext('SRID=4326;POINT(107.6191 -6.8915)'),
    'Jl. Dipati Ukur No. 112, Coblong, Kota Bandung'
  ),
  (
    '22222222-2222-4222-8222-222222222204',
    'Farhan Hakim',
    'Bank Pangan Cisadane',
    'food_bank',
    'recipient',
    '+628191100504',
    true,
    st_geogfromtext('SRID=4326;POINT(106.6319 -6.1783)'),
    'Jl. Daan Mogot Km 21, Kota Tangerang'
  ),
  (
    '33333333-3333-4333-8333-333333333301',
    'Rizky Pratama',
    'Relawan Kurir Jabodetabek',
    'individual',
    'courier',
    '+628129000601',
    true,
    st_geogfromtext('SRID=4326;POINT(106.8271 -6.1944)'),
    'Bundaran HI Hub, Jakarta Pusat'
  ),
  (
    '33333333-3333-4333-8333-333333333302',
    'Dina Kartika',
    'Relawan Kurir Bandung',
    'individual',
    'courier',
    '+628132000602',
    true,
    st_geogfromtext('SRID=4326;POINT(107.6131 -6.9024)'),
    'Gedung Sate Hub, Kota Bandung'
  ),
  (
    '44444444-4444-4444-8444-444444444401',
    'Budi Santoso',
    'PanganRescue Operations',
    'food_bank',
    'admin',
    '+628111000999',
    true,
    st_geogfromtext('SRID=4326;POINT(106.8272 -6.1754)'),
    'Jl. Medan Merdeka Selatan No. 18, Jakarta Pusat'
  )
on conflict (id) do update set
  full_name = excluded.full_name,
  organization_name = excluded.organization_name,
  organization_type = excluded.organization_type,
  role = excluded.role,
  phone = excluded.phone,
  verified = excluded.verified,
  location = excluded.location,
  address = excluded.address;

-- =============================================================================
-- 3. SURPLUS LISTINGS (ACTIVE URGENT, AVAILABLE & HISTORICAL DELIVERED)
-- =============================================================================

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
) values
  -- Urgent (< 2h remaining)
  (
    'aaaa1111-1111-4111-8111-111111111101',
    '11111111-1111-4111-8111-111111111101',
    'Nasi Box Banquet & Ayam Panggang Menteng',
    'prepared_meal',
    'chilled',
    85,
    34.00,
    now() + interval '50 minutes',
    'urgent',
    'Loading Dock B, Hotel Aryaduta Menteng, Jakarta Pusat',
    st_geogfromtext('SRID=4326;POINT(106.8342 -6.1823)'),
    'Terbungkus food-grade box, suhu simpan terjaga 4C. Bebas daging babi.'
  ),
  (
    'aaaa1111-1111-4111-8111-111111111102',
    '11111111-1111-4111-8111-111111111102',
    'Roti Tawar Gandum & Croissant Sore Braga',
    'bakery',
    'ambient',
    64,
    19.20,
    now() + interval '105 minutes',
    'urgent',
    'Pintu Samping Toko Roti Heritage Braga No. 57, Bandung',
    st_geogfromtext('SRID=4326;POINT(107.6094 -6.9178)'),
    'Dipanggang pagi ini. Mengandung gluten dan susu; dikemas dalam dus tertutup.'
  ),
  -- Available (> 2h remaining)
  (
    'aaaa1111-1111-4111-8111-111111111103',
    '11111111-1111-4111-8111-111111111103',
    'Paket Sayur Segar & Buah Potong BSD',
    'produce',
    'chilled',
    120,
    48.00,
    now() + interval '3 hours 30 minutes',
    'available',
    'Area Fresh Dock Pasar Segar BSD City, Tangerang Selatan',
    st_geogfromtext('SRID=4326;POINT(106.6524 -6.3016)'),
    'Pisang cavendish, wortel, dan bayam siap olah dalam krat bersih.'
  ),
  (
    'aaaa1111-1111-4111-8111-111111111104',
    '11111111-1111-4111-8111-111111111104',
    'Rendang Sapi Beku & Lauk Siap Saji Senopati',
    'protein',
    'frozen',
    70,
    28.00,
    now() + interval '5 hours 15 minutes',
    'available',
    'Jl. Senopati No. 68, Kebayoran Baru, Jakarta Selatan',
    st_geogfromtext('SRID=4326;POINT(106.8109 -6.2325)'),
    'Vakum sealed per 1 kg, simpan beku -18C. Siap panaskan.'
  ),
  -- Historical delivered listings (for completed rescues + impact telemetry)
  (
    'aaaa1111-1111-4111-8111-111111111105',
    '11111111-1111-4111-8111-111111111101',
    'Paket Makan Malam Prasmanan Hotel Menteng',
    'prepared_meal',
    'chilled',
    110,
    44.00,
    now() - interval '1 day',
    'delivered',
    'Loading Dock B, Hotel Aryaduta Menteng, Jakarta Pusat',
    st_geogfromtext('SRID=4326;POINT(106.8342 -6.1823)'),
    'Diserahkan dalam thermobox tersegel.'
  ),
  (
    'aaaa1111-1111-4111-8111-111111111106',
    '11111111-1111-4111-8111-111111111102',
    'Aneka Roti Manis & Pastry Braga',
    'bakery',
    'ambient',
    90,
    27.00,
    now() - interval '2 days',
    'delivered',
    'Jl. Braga No. 57, Kota Bandung',
    st_geogfromtext('SRID=4326;POINT(107.6094 -6.9178)'),
    'Kemasan kertas food-grade utuh.'
  ),
  (
    'aaaa1111-1111-4111-8111-111111111107',
    '11111111-1111-4111-8111-111111111103',
    'Bahan Pangan Pokok & Susu UHT Tangerang',
    'dairy',
    'chilled',
    150,
    62.50,
    now() - interval '3 days',
    'delivered',
    'Pasar Segar BSD City, Tangerang Selatan',
    st_geogfromtext('SRID=4326;POINT(106.6524 -6.3016)'),
    'Tanggal kedaluwarsa masih 5 hari ke depan.'
  )
on conflict (id) do nothing;

-- =============================================================================
-- 4. COMPLETED CLAIMS & IMPACT EVENTS
-- =============================================================================

insert into public.claims (
  id,
  listing_id,
  recipient_id,
  courier_id,
  claimed_portions,
  handover_code,
  status,
  safety_checklist,
  claimed_at,
  delivered_at
) values
  (
    'bbbb1111-1111-4111-8111-111111111105',
    'aaaa1111-1111-4111-8111-111111111105',
    '22222222-2222-4222-8222-222222222201',
    '33333333-3333-4333-8333-333333333301',
    110,
    'PR-JKT901',
    'delivered',
    '{"packaging_intact":true,"temperature_verified":true,"allergen_labeled":true}'::jsonb,
    now() - interval '1 day 3 hours',
    now() - interval '1 day 1 hour'
  ),
  (
    'bbbb1111-1111-4111-8111-111111111106',
    'aaaa1111-1111-4111-8111-111111111106',
    '22222222-2222-4222-8222-222222222202',
    '33333333-3333-4333-8333-333333333302',
    90,
    'PR-BDG402',
    'delivered',
    '{"packaging_intact":true,"temperature_verified":true,"allergen_labeled":true}'::jsonb,
    now() - interval '2 days 4 hours',
    now() - interval '2 days 2 hours'
  ),
  (
    'bbbb1111-1111-4111-8111-111111111107',
    'aaaa1111-1111-4111-8111-111111111107',
    '22222222-2222-4222-8222-222222222204',
    '33333333-3333-4333-8333-333333333301',
    150,
    'PR-TNG708',
    'delivered',
    '{"packaging_intact":true,"temperature_verified":true,"allergen_labeled":true}'::jsonb,
    now() - interval '3 days 5 hours',
    now() - interval '3 days 2 hours'
  )
on conflict (id) do nothing;

insert into public.impact_events (
  id,
  claim_id,
  weight_kg,
  portions,
  co2_saved_kg,
  recorded_at
) values
  (
    'cccc1111-1111-4111-8111-111111111105',
    'bbbb1111-1111-4111-8111-111111111105',
    44.00,
    110,
    110.00,
    now() - interval '1 day 1 hour'
  ),
  (
    'cccc1111-1111-4111-8111-111111111106',
    'bbbb1111-1111-4111-8111-111111111106',
    27.00,
    90,
    67.50,
    now() - interval '2 days 2 hours'
  ),
  (
    'cccc1111-1111-4111-8111-111111111107',
    'bbbb1111-1111-4111-8111-111111111107',
    62.50,
    150,
    156.25,
    now() - interval '3 days 2 hours'
  )
on conflict (id) do nothing;

commit;
