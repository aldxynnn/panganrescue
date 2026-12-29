import path from "node:path";
import type { NextConfig } from "next";

const isDevelopment = process.env.NODE_ENV === "development";

function buildContentSecurityPolicy(): string {
  const scriptSrc = ["'self'", "'unsafe-inline'", ...(isDevelopment ? ["'unsafe-eval'"] : [])].join(
    " ",
  );

  const api = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const localApi =
    api && /^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(api) ? new URL(api).origin : "";
  const connectSrc = [
    ...(localApi ? [localApi, localApi.replace("http:", "ws:")] : []),
    "'self'",
    "https://*.supabase.co",
    "wss://*.supabase.co",
    "https://tiles.openfreemap.org",
    "https://basemaps.cartocdn.com",
    "https://*.basemaps.cartocdn.com",
    "https://router.project-osrm.org",
    "https://photon.komoot.io",
    "https://nominatim.openstreetmap.org",
    ...(isDevelopment
      ? ["http://127.0.0.1:*", "ws://127.0.0.1:*", "http://localhost:*", "ws://localhost:*"]
      : []),
  ].join(" ");

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob: " +
      localApi +
      " https://*.supabase.co https://tiles.openfreemap.org https://basemaps.cartocdn.com https://*.basemaps.cartocdn.com",
    `connect-src ${connectSrc}`,
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    "media-src 'self' blob:",
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ];

  return directives.join("; ");
}

const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: buildContentSecurityPolicy(),
  },
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(self), geolocation=(self), microphone=(), payment=(), usb=()",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: path.resolve(process.cwd()),
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
      {
        protocol: "http",
        hostname: "127.0.0.1",
      },
      {
        protocol: "http",
        hostname: "localhost",
      },
    ],
  },
  eslint: {
    // Explicit `npm run lint` runs ESLint 9 with --max-warnings=0 in CI & phase gates.
    ignoreDuringBuilds: true,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
