import { URGENT_WINDOW_MS } from "@/lib/domain/expiry";
import type {
  CategoryImpactBreakdown,
  DailyImpactTrendPoint,
  PublicImpactSummary,
  RecentVerifiedRescue,
  StorageType,
} from "@/types/database";
import type { ProfileSummary } from "@/services/listings";

export interface DemoCorridorSeedListing {
  id: string;
  donor_id: string;
  title: string;
  food_category: string;
  storage_type: StorageType;
  quantity_portions: number;
  weight_kg: number;
  minutesRemaining: number;
  pickup_address: string;
  latitude: number;
  longitude: number;
  safety_notes: string;
  donor: ProfileSummary;
}

export const DEMO_CORRIDOR_LISTINGS: readonly DemoCorridorSeedListing[] = [
  {
    id: "aaaa1111-1111-4111-8111-111111111101",
    donor_id: "11111111-1111-4111-8111-111111111101",
    title: "Nasi Box Banquet & Ayam Panggang Menteng",
    food_category: "prepared_meal",
    storage_type: "chilled",
    quantity_portions: 85,
    weight_kg: 34.0,
    minutesRemaining: 50,
    pickup_address: "Loading Dock B, Hotel Aryaduta Menteng, Jakarta Pusat",
    latitude: -6.1823,
    longitude: 106.8342,
    safety_notes: "Terbungkus food-grade box, suhu simpan terjaga 4C. Bebas daging babi.",
    donor: {
      id: "11111111-1111-4111-8111-111111111101",
      full_name: "Chef Hendra Wijaya",
      organization_name: "Hotel Aryaduta Menteng",
      organization_type: "hotel",
      verified: true,
      phone: null,
      address: "Menteng, Jakarta Pusat",
    },
  },
  {
    id: "aaaa1111-1111-4111-8111-111111111108",
    donor_id: "11111111-1111-4111-8111-111111111104",
    title: "Paket Nasi Uduk & Lauk Hangat Sudirman",
    food_category: "prepared_meal",
    storage_type: "ambient",
    quantity_portions: 55,
    weight_kg: 22.0,
    minutesRemaining: 95,
    pickup_address: "Jl. Jenderal Sudirman Kav. 52, Jakarta Selatan",
    latitude: -6.2241,
    longitude: 106.8095,
    safety_notes: "Dikemas dalam kotak kertas berlabel waktu masak. Konsumsi dalam 2 jam.",
    donor: {
      id: "11111111-1111-4111-8111-111111111104",
      full_name: "Maya Puspita",
      organization_name: "Dapur Nusantara Senopati",
      organization_type: "restaurant",
      verified: true,
      phone: null,
      address: "Kebayoran Baru, Jakarta Selatan",
    },
  },
  {
    id: "aaaa1111-1111-4111-8111-111111111109",
    donor_id: "11111111-1111-4111-8111-111111111101",
    title: "Roti Brioche & Sandwich Kemang",
    food_category: "bakery",
    storage_type: "ambient",
    quantity_portions: 48,
    weight_kg: 14.4,
    minutesRemaining: 165,
    pickup_address: "Jl. Kemang Raya No. 29, Jakarta Selatan",
    latitude: -6.2608,
    longitude: 106.8147,
    safety_notes: "Mengandung susu & gandum. Kemasan plastik tertutup rapat.",
    donor: {
      id: "11111111-1111-4111-8111-111111111101",
      full_name: "Chef Hendra Wijaya",
      organization_name: "Hotel Aryaduta Menteng",
      organization_type: "hotel",
      verified: true,
      phone: null,
      address: "Menteng, Jakarta Pusat",
    },
  },
  {
    id: "aaaa1111-1111-4111-8111-111111111104",
    donor_id: "11111111-1111-4111-8111-111111111104",
    title: "Rendang Sapi Beku & Lauk Siap Saji Senopati",
    food_category: "protein",
    storage_type: "frozen",
    quantity_portions: 70,
    weight_kg: 28.0,
    minutesRemaining: 315,
    pickup_address: "Jl. Senopati No. 68, Kebayoran Baru, Jakarta Selatan",
    latitude: -6.2325,
    longitude: 106.8109,
    safety_notes: "Vakum sealed per 1 kg, simpan beku -18C. Siap panaskan.",
    donor: {
      id: "11111111-1111-4111-8111-111111111104",
      full_name: "Maya Puspita",
      organization_name: "Dapur Nusantara Senopati",
      organization_type: "restaurant",
      verified: true,
      phone: null,
      address: "Kebayoran Baru, Jakarta Selatan",
    },
  },
  {
    id: "aaaa1111-1111-4111-8111-111111111103",
    donor_id: "11111111-1111-4111-8111-111111111103",
    title: "Paket Sayur Segar & Buah Potong BSD",
    food_category: "produce",
    storage_type: "chilled",
    quantity_portions: 120,
    weight_kg: 48.0,
    minutesRemaining: 210,
    pickup_address: "Area Fresh Dock Pasar Segar BSD City, Tangerang Selatan",
    latitude: -6.3016,
    longitude: 106.6524,
    safety_notes: "Pisang cavendish, wortel, dan bayam siap olah dalam krat bersih.",
    donor: {
      id: "11111111-1111-4111-8111-111111111103",
      full_name: "Agus Setiawan",
      organization_name: "Pasar Segar BSD City",
      organization_type: "supermarket",
      verified: true,
      phone: null,
      address: "BSD City, Tangerang Selatan",
    },
  },
  {
    id: "aaaa1111-1111-4111-8111-111111111102",
    donor_id: "11111111-1111-4111-8111-111111111102",
    title: "Roti Tawar Gandum & Croissant Sore Braga",
    food_category: "bakery",
    storage_type: "ambient",
    quantity_portions: 64,
    weight_kg: 19.2,
    minutesRemaining: 105,
    pickup_address: "Pintu Samping Toko Roti Heritage Braga No. 57, Bandung",
    latitude: -6.9178,
    longitude: 107.6094,
    safety_notes: "Dipanggang pagi ini. Mengandung gluten dan susu; dikemas dalam dus tertutup.",
    donor: {
      id: "11111111-1111-4111-8111-111111111102",
      full_name: "Siti Nurhaliza",
      organization_name: "Toko Roti Heritage Braga",
      organization_type: "bakery",
      verified: true,
      phone: null,
      address: "Sumur Bandung, Kota Bandung",
    },
  },
];

const DEMO_DAILY_PROFILE: readonly {
  weight_kg: number;
  portions: number;
  co2_saved_kg: number;
  rescues: number;
}[] = [
  { weight_kg: 42.5, portions: 112, co2_saved_kg: 106.25, rescues: 2 },
  { weight_kg: 58.0, portions: 145, co2_saved_kg: 150.8, rescues: 3 },
  { weight_kg: 36.2, portions: 92, co2_saved_kg: 86.4, rescues: 2 },
  { weight_kg: 74.0, portions: 185, co2_saved_kg: 192.4, rescues: 4 },
  { weight_kg: 61.8, portions: 156, co2_saved_kg: 154.5, rescues: 3 },
  { weight_kg: 89.4, portions: 224, co2_saved_kg: 232.4, rescues: 4 },
  { weight_kg: 53.0, portions: 134, co2_saved_kg: 128.2, rescues: 3 },
  { weight_kg: 67.5, portions: 170, co2_saved_kg: 175.5, rescues: 3 },
  { weight_kg: 94.2, portions: 236, co2_saved_kg: 254.3, rescues: 5 },
  { weight_kg: 82.0, portions: 205, co2_saved_kg: 213.2, rescues: 4 },
  { weight_kg: 62.5, portions: 150, co2_saved_kg: 156.25, rescues: 3 },
  { weight_kg: 78.0, portions: 196, co2_saved_kg: 195.0, rescues: 4 },
  { weight_kg: 104.5, portions: 262, co2_saved_kg: 282.15, rescues: 5 },
  { weight_kg: 91.4, portions: 228, co2_saved_kg: 246.78, rescues: 4 },
];

const DEMO_CATEGORIES: readonly CategoryImpactBreakdown[] = [
  {
    food_category: "prepared_meal",
    weight_kg: 348.0,
    portions: 870,
    co2_saved_kg: 974.4,
    rescues: 16,
  },
  { food_category: "produce", weight_kg: 242.5, portions: 606, co2_saved_kg: 339.5, rescues: 11 },
  { food_category: "bakery", weight_kg: 164.0, portions: 546, co2_saved_kg: 278.8, rescues: 10 },
  { food_category: "protein", weight_kg: 112.0, portions: 280, co2_saved_kg: 470.4, rescues: 5 },
  { food_category: "dairy", weight_kg: 84.5, portions: 212, co2_saved_kg: 261.95, rescues: 4 },
  { food_category: "packaged", weight_kg: 44.0, portions: 81, co2_saved_kg: 88.0, rescues: 3 },
];

export function buildDemoPublicImpactSummary(now: Date = new Date()): PublicImpactSummary {
  const baseUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

  const daily_trend: DailyImpactTrendPoint[] = DEMO_DAILY_PROFILE.map((entry, idx) => {
    const dayOffset = idx - (DEMO_DAILY_PROFILE.length - 1);
    const dayDate = new Date(baseUtc + dayOffset * 86_400_000);
    return {
      date: dayDate.toISOString().slice(0, 10),
      weight_kg: entry.weight_kg,
      portions: entry.portions,
      co2_saved_kg: entry.co2_saved_kg,
      rescues: entry.rescues,
    };
  });

  const totals = daily_trend.reduce(
    (acc, day) => ({
      total_weight_kg: Math.round((acc.total_weight_kg + day.weight_kg) * 100) / 100,
      total_portions: acc.total_portions + day.portions,
      total_co2_saved_kg: Math.round((acc.total_co2_saved_kg + day.co2_saved_kg) * 100) / 100,
      total_rescues: acc.total_rescues + day.rescues,
      active_urgent_count: DEMO_CORRIDOR_LISTINGS.filter((item) => {
        const remainingMs = item.minutesRemaining * 60_000;
        return remainingMs > 0 && remainingMs <= URGENT_WINDOW_MS;
      }).length,
    }),
    {
      total_weight_kg: 0,
      total_portions: 0,
      total_co2_saved_kg: 0,
      total_rescues: 0,
      active_urgent_count: 0,
    },
  );

  const recent_rescues: RecentVerifiedRescue[] = [
    {
      id: "bbbb1111-1111-4111-8111-111111111105",
      organization_name: "Komunitas Relawan Nasi Malam Dukuh Atas",
      organization_type: "street_outreach",
      area: "Jakarta Pusat",
      food_category: "prepared_meal",
      portions: 110,
      weight_kg: 44.0,
      co2_saved_kg: 123.2,
      delivered_at: new Date(now.getTime() - 2 * 3600_000).toISOString(),
    },
    {
      id: "bbbb1111-1111-4111-8111-111111111106",
      organization_name: "Relawan Jalanan Braga-Alun-Alun",
      organization_type: "street_outreach",
      area: "Kota Bandung",
      food_category: "bakery",
      portions: 90,
      weight_kg: 27.0,
      co2_saved_kg: 45.9,
      delivered_at: new Date(now.getTime() - 7 * 3600_000).toISOString(),
    },
    {
      id: "bbbb1111-1111-4111-8111-111111111107",
      organization_name: "Bank Pangan Cisadane",
      organization_type: "food_bank",
      area: "Kota Tangerang",
      food_category: "dairy",
      portions: 150,
      weight_kg: 62.5,
      co2_saved_kg: 193.75,
      delivered_at: new Date(now.getTime() - 19 * 3600_000).toISOString(),
    },
    {
      id: "bbbb1111-1111-4111-8111-111111111108",
      organization_name: "Panti Asuhan Kasih Bunda",
      organization_type: "orphanage",
      area: "Kota Bandung",
      food_category: "prepared_meal",
      portions: 76,
      weight_kg: 30.4,
      co2_saved_kg: 85.12,
      delivered_at: new Date(now.getTime() - 28 * 3600_000).toISOString(),
    },
    {
      id: "bbbb1111-1111-4111-8111-111111111109",
      organization_name: "Komunitas Relawan Nasi Malam Dukuh Atas",
      organization_type: "street_outreach",
      area: "Jakarta Selatan",
      food_category: "protein",
      portions: 68,
      weight_kg: 27.2,
      co2_saved_kg: 114.24,
      delivered_at: new Date(now.getTime() - 41 * 3600_000).toISOString(),
    },
    {
      id: "bbbb1111-1111-4111-8111-111111111110",
      organization_name: "Bank Pangan Cisadane",
      organization_type: "food_bank",
      area: "Tangerang Selatan",
      food_category: "produce",
      portions: 125,
      weight_kg: 50.0,
      co2_saved_kg: 70.0,
      delivered_at: new Date(now.getTime() - 56 * 3600_000).toISOString(),
    },
    {
      id: "bbbb1111-1111-4111-8111-111111111111",
      organization_name: "Panti Asuhan Kasih Bunda",
      organization_type: "orphanage",
      area: "Kota Bandung",
      food_category: "bakery",
      portions: 60,
      weight_kg: 18.0,
      co2_saved_kg: 30.6,
      delivered_at: new Date(now.getTime() - 74 * 3600_000).toISOString(),
    },
    {
      id: "bbbb1111-1111-4111-8111-111111111112",
      organization_name: "Relawan Jalanan Braga-Alun-Alun",
      organization_type: "street_outreach",
      area: "Jakarta Pusat",
      food_category: "packaged",
      portions: 81,
      weight_kg: 32.4,
      co2_saved_kg: 64.8,
      delivered_at: new Date(now.getTime() - 96 * 3600_000).toISOString(),
    },
  ];

  return {
    totals,
    daily_trend,
    category_breakdown: [...DEMO_CATEGORIES],
    recent_rescues,
  };
}
