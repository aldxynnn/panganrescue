import fs from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const OFFLINE_MAPLIBRE_STYLE = JSON.stringify({
  version: 8,
  sources: {},
  layers: [
    {
      id: "background",
      type: "background",
      paint: { "background-color": "#F3F4F0" },
    },
  ],
});

const TRANSPARENT_PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

async function setupDeterministicPage(page: Page): Promise<string[]> {
  const runtimeErrors: string[] = [];

  await page.addInitScript(() => {
    const w = window as unknown as { __cspViolations?: string[] };
    w.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      const detail = `${event.violatedDirective} blocked ${event.blockedURI || "inline"}`;
      w.__cspViolations?.push(detail);
      console.error(`CSP violation: ${detail}`);
    });
  });

  page.on("console", (message) => {
    const text = message.text();
    if (message.type() === "error") {
      runtimeErrors.push(`console.error: ${text}`);
    } else if (
      message.type() === "warning" &&
      /hydrat|did not match|minified react error/i.test(text)
    ) {
      runtimeErrors.push(`console.warn(hydration): ${text}`);
    }
  });

  page.on("pageerror", (error) => {
    runtimeErrors.push(`pageerror: ${error.message}`);
  });

  await page.routeWebSocket(/supabase\.co/, (ws) => {
    ws.close();
  });

  await page.route("https://*.supabase.co/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    });
  });

  await page.route("https://tiles.openfreemap.org/**", async (route) => {
    if (route.request().url().includes("/styles/")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: OFFLINE_MAPLIBRE_STYLE,
      });
      return;
    }
    await route.fulfill({ status: 204, body: "" });
  });

  await page.route("https://basemaps.cartocdn.com/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: OFFLINE_MAPLIBRE_STYLE,
    });
  });

  await page.route("https://*.basemaps.cartocdn.com/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "image/png",
      body: TRANSPARENT_PNG_1X1,
    });
  });

  await page.route("**/api/geocode**", async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.has("lat")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          address: "Jl. Braga No. 57, Sumur Bandung, Kota Bandung",
          source: "nominatim",
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        results: [
          {
            id: "photon-braga-1",
            label: "Jl. Braga No. 57, Sumur Bandung, Kota Bandung",
            secondaryLabel: "Kota Bandung, Jawa Barat",
            latitude: -6.9178,
            longitude: 107.6094,
            source: "photon",
          },
        ],
        source: "photon",
      }),
    });
  });

  await page.route("**/api/route-eta**", async (route) => {
    const url = new URL(route.request().url());
    const originLat = Number(url.searchParams.get("originLat") ?? -6.1823);
    const originLng = Number(url.searchParams.get("originLng") ?? 106.8342);
    const destLat = Number(url.searchParams.get("destLat") ?? -6.2022);
    const destLng = Number(url.searchParams.get("destLng") ?? 106.8229);

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        route: {
          distanceKm: 2.8,
          durationMinutes: 8,
          coordinates: [
            [originLng, originLat],
            [(originLng + destLng) / 2, (originLat + destLat) / 2],
            [destLng, destLat],
          ],
          source: "haversine_fallback",
        },
        cached: false,
      }),
    });
  });

  return runtimeErrors;
}

async function expectNoHorizontalOverflow(page: Page, contextLabel: string) {
  const dimensions = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    dimensions.scrollWidth,
    `Horizontal overflow detected on ${contextLabel}: scrollWidth=${dimensions.scrollWidth} > innerWidth=${dimensions.innerWidth}`,
  ).toBeLessThanOrEqual(dimensions.innerWidth);
}

test.describe("PanganRescue Critical Public & Auth Flows", () => {
  test("Landing page (/) defaults to Indonesian, renders clustered MapLibre map, KPIs, and public footer with zero console errors", async ({
    page,
  }) => {
    const errors = await setupDeterministicPage(page);
    await page.goto("/", { waitUntil: "networkidle" });

    await expect(page.locator("html")).toHaveAttribute("lang", "id");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /Setiap porsi punya tujuan/i,
      }),
    ).toBeVisible();

    for (const label of [
      "Porsi Tersalurkan",
      "Berat Pangan Terselamatkan",
      "Emisi CO₂e Dihindari",
      "Penyelamatan Selesai",
    ]) {
      const card = page.locator("div", { hasText: label }).first();
      await expect(card).toBeVisible();
    }

    const rescueCta = page.getByRole("link", { name: /Lihat semua makanan/i }).first();
    const impactCta = page.getByRole("link", { name: /Lihat Laporan Dampak/i }).first();
    await expect(rescueCta).toHaveAttribute("href", "/rescue");
    await expect(impactCta).toHaveAttribute("href", "/impact");

    const mapRegion = page.locator('[data-testid="rescue-map-region"]');
    await expect(mapRegion).toHaveAttribute("data-clustered", "true");
    await expect(mapRegion.locator("canvas").first()).toBeVisible({ timeout: 15_000 });

    await expect(page.getByText(/3 mendesak aktif/i)).toBeVisible();
    await expect(page.getByText("Nasi Box Banquet & Ayam Panggang Menteng").first()).toBeVisible();

    // Corridor tab filters live MapLibre preview smoothly (including Bandung)
    await page.getByRole("button", { name: "Bandung", exact: true }).click();
    await expect(page.getByText("Roti Tawar Gandum & Croissant Sore Braga").first()).toBeVisible();

    await expect(
      page.locator('a[href^="/rescue?city=bandung&radius=25&listing="]').first(),
    ).toBeVisible();
    await page.getByRole("button", { name: "2 paket", exact: true }).click();
    await expect(page.locator("#jejak h3")).toContainText("24");
    await page.getByRole("button", { name: /Di perjalanan/i }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Cikini");
    await page.getByRole("button", { name: /Sampai tujuan/i }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("24");
    const stages = page.getByRole("group", { name: "Tahap penyaluran" });
    await stages.getByRole("button", { name: "Berikutnya" }).click();
    await expect(page.locator("main h1")).toContainText("Setiap porsi");
    await stages.getByRole("button", { name: "Sebelumnya" }).click();
    await expect(page.locator("main h1")).toContainText("24");
    await page.keyboard.press("ArrowRight");
    await expect(stages.getByRole("button", { name: /Dari dapur/ })).toBeFocused();
    // Public navigation should only lead to product pages.
    const footer = page.getByTestId("public-footer");
    await expect(footer).toBeVisible();
    await expect(
      page.locator('a[href*="github.com"], a[href="/engineering"], a[href="/demo"]'),
    ).toHaveCount(0);
    await expect(footer.getByRole("link", { name: /Cara kerja/i })).toHaveAttribute(
      "href",
      "/#cara-kerja",
    );
    await expect(footer.getByRole("link", { name: /Syarat penggunaan/i })).toHaveAttribute(
      "href",
      "/privacy#terms",
    );
    await expect(footer.getByRole("link", { name: /Kebijakan Privasi/i })).toHaveAttribute(
      "href",
      "/privacy",
    );

    expect(errors).toEqual([]);
  });

  test("Mobile navigation and account help stay within the product", async ({ page }) => {
    const errors = await setupDeterministicPage(page);
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.locator(".pr-arrows")).toBeHidden();
    await page.getByRole("button", { name: /Di perjalanan/i }).click();
    await expect(page.locator("main h1")).toContainText("Cikini");
    await page.locator('header button[aria-controls="site-navigation"]').click();
    await expect(page.locator("#site-navigation")).toBeVisible();
    await expect(
      page.locator('a[href*="github.com"],a[href="/demo"],a[href="/engineering"]'),
    ).toHaveCount(0);
    await page.keyboard.press("Escape");
    const footer = page.getByTestId("public-footer");
    await footer.getByRole("link", { name: "Syarat penggunaan" }).click();
    await expect(page).toHaveURL(/\/privacy#terms$/);
    await expect(page.locator("#terms h2")).toBeInViewport();
    await expect(page.locator("main")).not.toContainText(/GitHub|SECURITY\.md|PostGIS|PostgreSQL/i);
    await footer.locator('a[href="#top"]').click();
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
    await expectNoHorizontalOverflow(page, "Privacy and terms (320px)");
    expect(errors).toEqual([]);
  });

  test("Bilingual ID | EN toggle switches header, hero, KPI cards, and footer synchronously without flicker and persists across reload", async ({
    page,
  }) => {
    const errors = await setupDeterministicPage(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/", { waitUntil: "networkidle" });

    const idBtn = page.getByTestId("lang-id");
    const enBtn = page.getByTestId("lang-en");

    await expect(idBtn).toHaveAttribute("aria-pressed", "true");
    await expect(enBtn).toHaveAttribute("aria-pressed", "false");

    await enBtn.click();
    await expect(enBtn).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /Every portion has a purpose/i,
      }),
    ).toBeVisible();
    await expect(page.getByText("Portions Delivered").first()).toBeVisible();
    await expect(
      page.getByTestId("public-footer").getByRole("link", { name: /Privacy Policy/i }),
    ).toBeVisible();

    // Persists across route navigation & reload
    await page.goto("/rescue", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1, name: /Sharing table/i })).toBeVisible();

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1, name: /Sharing table/i })).toBeVisible();
    await expect(page.getByTestId("lang-en")).toHaveAttribute("aria-pressed", "true");

    // Switch back to ID
    await page.getByTestId("lang-id").click();
    await expect(page.getByRole("heading", { level: 1, name: /Meja berbagi/i })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "id");

    expect(errors).toEqual([]);
  });

  test("Public /rescue renders split-screen clustered MapLibre map, dynamic radius subtitle, filters, and footer", async ({
    page,
  }) => {
    const errors = await setupDeterministicPage(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/rescue", { waitUntil: "domcontentloaded" });
    await page.getByTestId("mobile-view-toggle").getByRole("button").nth(1).click();
    const mapRegion = page.locator('[data-testid="rescue-map-region"]');
    await expect(mapRegion).toHaveAttribute("data-clustered", "true");
    const mapCanvas = mapRegion.locator("canvas").first();
    await expect(mapCanvas).toBeVisible({ timeout: 15_000 });

    // Dynamic radius subtitle matches active default radius button (10 km, never hardcoded 15 km)
    await expect(page.getByRole("button", { name: "10 km", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByText(/dalam radius 10 km dari Jakarta Pusat/i)).toBeVisible();

    // Switching radius buttons dynamically updates subtitle text
    await page.getByRole("button", { name: "5 km", exact: true }).click();
    await expect(page.getByText(/dalam radius 5 km dari Jakarta Pusat/i)).toBeVisible();
    await page.getByRole("button", { name: "25 km", exact: true }).click();
    await expect(page.getByText(/dalam radius 25 km dari Jakarta Pusat/i)).toBeVisible();
    await page.getByRole("button", { name: "10 km", exact: true }).click();
    await expect(page.getByText(/dalam radius 10 km dari Jakarta Pusat/i)).toBeVisible();

    const firstFeedHeading = page.locator("main h2").first();
    await expect(firstFeedHeading).toBeVisible();

    const mapBox = await mapCanvas.boundingBox();
    const feedBox = await firstFeedHeading.boundingBox();
    expect(mapBox).not.toBeNull();
    expect(feedBox).not.toBeNull();
    if (mapBox && feedBox) {
      expect(mapBox.x).toBeLessThan(feedBox.x);
    }

    await page.locator('[aria-controls="meal-filters"]').click();
    // Filter by Urgency -> Critical (< 2 jam tersisa)
    await page.locator("#rescueUrgencyFilter").click();
    await page.getByRole("option", { name: /Kritis/i }).click();

    const criticalHeadings = page.locator("main h2");
    await expect(criticalHeadings.first()).toBeVisible();
    const countAfterUrgency = await criticalHeadings.count();
    expect(countAfterUrgency).toBeGreaterThan(0);
    expect(countAfterUrgency).toBeLessThan(6);

    // Reset urgency and filter by Storage -> Frozen (Beku)
    await page.locator("#rescueUrgencyFilter").click();
    await page.getByRole("option", { name: /Semua waktu/i }).click();

    await page.locator("#rescueStorageFilter").click();
    await page.getByRole("option", { name: /Beku/i }).click();

    await expect(page.getByText(/Rendang Sapi Beku/i).first()).toBeVisible();
    await expect(page.locator("main h2")).toHaveCount(1);

    await expect(page.getByTestId("public-footer")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("Public /rescue hydrates SSR initialListings immediately without skeleton lock even when client refetch is slow", async ({
    page,
  }) => {
    const errors = await setupDeterministicPage(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.route("**/api/listings/nearby**", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 4000));
      await route.continue();
    });

    await page.goto("/rescue", { waitUntil: "domcontentloaded" });

    await expect(
      page.getByRole("button", { name: "Nasi Box Banquet & Ayam Panggang Menteng" }),
    ).toBeVisible({ timeout: 2500 });

    await page.getByTestId("mobile-view-toggle").getByRole("button").nth(1).click();
    // Wait for client hydration (MapLibre client region mounts) while /api/listings/nearby is still held open
    await expect(page.locator('[data-testid="rescue-map-region"]')).toBeVisible({ timeout: 5000 });

    await page.getByTestId("lang-en").click();
    await expect(page.getByRole("heading", { level: 1, name: /Sharing table/i })).toBeVisible();
    await page.getByTestId("lang-id").click();
    await expect(page.getByRole("heading", { level: 1, name: /Meja berbagi/i })).toBeVisible();

    expect(errors).toEqual([]);
  });

  test("Public /rescue mobile (390x844) supports Map/List toggle with zero horizontal overflow", async ({
    page,
  }) => {
    const errors = await setupDeterministicPage(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/rescue", { waitUntil: "domcontentloaded" });

    const toggleGroup = page.getByTestId("mobile-view-toggle");
    const mapToggle = toggleGroup.getByRole("button").nth(1);
    const listToggle = toggleGroup.getByRole("button").nth(0);
    await expect(listToggle).toHaveAttribute("aria-pressed", "true");
    await mapToggle.click();

    await expect(mapToggle).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('[data-testid="rescue-map-region"] canvas').first()).toBeVisible({
      timeout: 15_000,
    });
    await expectNoHorizontalOverflow(page, "/rescue mobile map view (390x844)");

    await listToggle.click();
    await expect(listToggle).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByRole("button", { name: "Nasi Box Banquet & Ayam Panggang Menteng" }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page, "/rescue mobile list view (390x844)");

    await mapToggle.click();
    await expect(mapToggle).toHaveAttribute("aria-pressed", "true");
    expect(errors).toEqual([]);
  });

  for (const viewport of [
    { name: "mobile", width: 390, height: 844 },
    { name: "tablet", width: 768, height: 1024 },
  ] as const) {
    test(`Zero horizontal overflow across all public & auth routes at ${viewport.name} (${viewport.width}x${viewport.height})`, async ({
      page,
    }) => {
      const errors = await setupDeterministicPage(page);
      await page.setViewportSize({ width: viewport.width, height: viewport.height });

      for (const route of [
        "/",
        "/rescue",
        "/impact",
        "/engineering",
        "/privacy",
        "/login",
        "/register",
        "/forgot-password",
        "/reset-password",
        "/offline",
      ] as const) {
        await page.goto(route, { waitUntil: "domcontentloaded" });
        if (route === "/rescue") {
          await page.getByTestId("mobile-view-toggle").getByRole("button").nth(1).click();
          await expect(
            page.locator('[data-testid="rescue-map-region"] canvas').first(),
          ).toBeVisible({ timeout: 15_000 });
          await expectNoHorizontalOverflow(
            page,
            `${route} map (${viewport.width}x${viewport.height})`,
          );
          await page.getByTestId("mobile-view-toggle").getByRole("button").nth(0).click();
          await expectNoHorizontalOverflow(
            page,
            `${route} list (${viewport.width}x${viewport.height})`,
          );
        } else {
          if (route === "/impact") {
            await expect(page.locator("svg.recharts-surface").first()).toBeVisible({
              timeout: 10_000,
            });
          }
          await expectNoHorizontalOverflow(page, `${route} (${viewport.width}x${viewport.height})`);
        }
      }

      expect(errors).toEqual([]);
    });
  }

  test("Public /impact renders KPI cards, Recharts charts, footer, and anonymized rescues with zero PII", async ({
    page,
    request,
  }) => {
    const errors = await setupDeterministicPage(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/impact", { waitUntil: "networkidle" });

    for (const heading of [
      "Berat Surplus Terselamatkan",
      "Porsi Makanan Tersalurkan",
      "Emisi CO₂e Dihindari",
      "Penyelamatan Selesai",
    ]) {
      await expect(page.getByText(heading).first()).toBeVisible();
    }

    const charts = page.locator("svg.recharts-surface");
    await expect(charts.first()).toBeVisible({ timeout: 10_000 });
    expect(await charts.count()).toBeGreaterThanOrEqual(2);

    await expect(page.getByText(/Pengiriman terbaru/i)).toBeVisible();
    await expect(page.getByTestId("public-footer")).toBeVisible();

    const bodyText = await page.locator("main").innerText();
    expect(bodyText).not.toMatch(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/);
    expect(bodyText).not.toMatch(/(\+62|08)\d{7,}/);
    expect(bodyText).not.toMatch(/\bJl\.\s/i);

    const apiResponse = await request.get("/api/impact");
    expect(apiResponse.status()).toBe(200);
    const json = (await apiResponse.json()) as {
      summary?: { recent_rescues?: Array<Record<string, unknown>> };
    };
    const serialized = JSON.stringify(json);
    expect(serialized).not.toMatch(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/);
    expect(serialized).not.toMatch(/(\+62|08)\d{7,}/);
    expect(serialized).not.toMatch(/\bJl\.\s/i);

    for (const rescue of json.summary?.recent_rescues ?? []) {
      expect(rescue).not.toHaveProperty("phone");
      expect(rescue).not.toHaveProperty("email");
      expect(rescue).not.toHaveProperty("address");
    }

    expect(errors).toEqual([]);
  });

  test("Login demo panel & Forgot Password / Reset Password flows work cleanly", async ({
    page,
  }) => {
    const errors = await setupDeterministicPage(page);
    await page.goto("/login", { waitUntil: "networkidle" });

    const expectedAccounts = [
      { role: "donor", email: "kitchen@aryadutamenteng.example.id" },
      { role: "recipient", email: "koordinator@nasimalamjakarta.example.id" },
      { role: "courier", email: "rizky.courier@panganrescue.example.id" },
      { role: "admin", email: "ops.admin@panganrescue.example.id" },
    ] as const;

    const emailInput = page.locator("#email");
    const passwordInput = page.locator("#password");

    for (const account of expectedAccounts) {
      await page.getByTestId(`demo-account-${account.role}`).click();
      await expect(emailInput).toHaveValue(account.email);
      await expect(passwordInput).toHaveValue("playwright-fixture");
    }

    // Navigate to Forgot Password via login link
    await page.getByRole("link", { name: /Lupa kata sandi\?/i }).click();
    await expect(page).toHaveURL(/\/forgot-password/);
    await expect(page.getByRole("heading", { name: /Lupa kata sandi\?/i })).toBeVisible();

    // Invalid email triggers Zod validation error
    await page.locator("#email").fill("not-an-email");
    await page.getByRole("button", { name: /Kirim Tautan Atur Ulang/i }).click();
    await expect(page.getByText(/valid email/i)).toBeVisible();

    // Reset password without recovery token displays clear expired/invalid notice
    await page.goto("/reset-password?error=expired", { waitUntil: "networkidle" });
    await expect(page.getByText(/Tautan pemulihan tidak valid/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /Minta Tautan Baru/i })).toHaveAttribute(
      "href",
      "/forgot-password",
    );

    expect(errors).toEqual([]);
  });

  test("Register page includes Map Pin Picker with geocoding autocomplete, confirm password, and Terms checkbox", async ({
    page,
  }) => {
    const errors = await setupDeterministicPage(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/register", { waitUntil: "networkidle" });

    await expect(page.locator('[data-testid="register-pin-map"] canvas').first()).toBeVisible({
      timeout: 15_000,
    });

    // Type query to trigger debounced geocoding autocomplete
    const addressInput = page.locator("#address");
    await addressInput.fill("Jl. Braga");
    const suggestion = page.getByRole("option", { name: /Jl\. Braga No\. 57/i });
    await expect(suggestion).toBeVisible({ timeout: 5000 });
    await suggestion.click();

    await expect(addressInput).toHaveValue(/Jl\. Braga No\. 57/);
    await expect(page.getByTestId("register-pin-coords")).toContainText("-6.91780, 107.60940");

    // Verify confirm password mismatch & terms checkbox Zod validation
    await page.locator("#fullName").fill("Nadia Kusuma");
    await page.locator("#organizationName").fill("Relawan Jalanan Braga");
    await page.locator("#email").fill("nadia@braga.example.id");
    await page.locator("#password").fill("StrongPass123!");
    await page.locator("#confirmPassword").fill("MismatchPass123!");
    await page.getByRole("button", { name: /Buat Akun/i }).click();

    await expect(page.getByText(/Passwords do not match/i)).toBeVisible();
    await expect(page.getByText(/Terms & Conditions/i).first()).toBeVisible();

    expect(errors).toEqual([]);
  });

  test("Unauthenticated /dashboard redirects to /login while protected APIs & cron return JSON 401", async ({
    page,
    request,
  }) => {
    const errors = await setupDeterministicPage(page);

    await page.goto("/dashboard", { waitUntil: "networkidle" });
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("heading", { name: /Masuk ke PanganRescue/i })).toBeVisible();

    for (const endpoint of [
      "/api/auth/me",
      "/api/admin/organizations",
      "/api/admin/audit-logs",
      "/api/cron/reseed-demo",
    ]) {
      const response = await request.get(endpoint, { maxRedirects: 0 });
      expect(response.status()).toBe(401);
      expect(response.headers()["content-type"]).toContain("application/json");
      const body = (await response.json()) as { error?: { code?: string } };
      expect(body.error?.code).toBe("UNAUTHORIZED");
    }

    for (const endpoint of ["/api/ai/analyze-food", "/api/uploads/pod-photo"]) {
      const response = await request.post(endpoint, { maxRedirects: 0 });
      expect(response.status()).toBe(401);
      expect(response.headers()["content-type"]).toContain("application/json");
      const body = (await response.json()) as { error?: { code?: string } };
      expect(body.error?.code).toBe("UNAUTHORIZED");
    }

    const etaResponse = await request.get(
      "/api/route-eta?originLat=-6.1823&originLng=106.8342&destLat=-6.2022&destLng=106.8229",
    );
    expect(etaResponse.status()).toBe(200);
    const etaJson = (await etaResponse.json()) as {
      route?: { distanceKm?: number; durationMinutes?: number; coordinates?: unknown[] };
    };
    expect(etaJson.route?.distanceKm).toBeGreaterThan(0);
    expect(etaJson.route?.durationMinutes).toBeGreaterThan(0);
    expect(Array.isArray(etaJson.route?.coordinates)).toBe(true);

    expect(errors).toEqual([]);
  });

  test("/rescue supports opt-in Urgent Surplus Alerts toast fallback and route ETA pill", async ({
    page,
  }) => {
    const errors = await setupDeterministicPage(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/rescue", { waitUntil: "domcontentloaded" });
    await page.getByTestId("mobile-view-toggle").getByRole("button").nth(1).click();
    await page.locator('[aria-controls="meal-filters"]').click();
    await expect(page.locator('[data-testid="rescue-map-region"] canvas').first()).toBeVisible({
      timeout: 15_000,
    });

    const alertToggle = page.getByTestId("urgent-alerts-toggle");
    await expect(alertToggle).toHaveAttribute("aria-checked", "false");
    await alertToggle.click();
    await expect(alertToggle).toHaveAttribute("aria-checked", "true");

    // Simulate incoming urgent surplus listing (<2h within 10km) and verify in-app toast fallback
    await page.evaluate(() => {
      window.dispatchEvent(
        new CustomEvent("panganrescue:urgent-listing-insert", {
          detail: {
            id: "urgent-live-test-1",
            title: "Nasi Padang Hangat Menteng Mendesak",
            status: "urgent",
            safe_until: new Date(Date.now() + 55 * 60_000).toISOString(),
            quantity_portions: 35,
            weight_kg: 14,
            pickup_address: "Jl. Menteng Raya No. 10, Jakarta Pusat",
            latitude: -6.1823,
            longitude: 106.8342,
          },
        }),
      );
    });

    await expect(page.getByTestId("urgent-alert-toast")).toBeVisible();
    await expect(page.getByTestId("urgent-alert-toast")).toContainText(
      "Nasi Padang Hangat Menteng Mendesak",
    );

    // Route ETA indicator badge visible on map for selected listing
    await expect(page.getByTestId("rescue-map-eta-pill")).toBeVisible();
    await expect(page.getByTestId("rescue-map-eta-pill")).toContainText("2.8 km");
    await expect(page.getByTestId("rescue-map-eta-pill")).toContainText("8 menit");

    expect(errors).toEqual([]);
  });

  test("AI Photo-to-Listing (heuristic fallback), WhatsApp link, QR Scanner manual modal, POD geofence, and ESG PDF downloads", async ({
    page,
    context,
  }) => {
    const errors = await setupDeterministicPage(page);
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: -6.2022, longitude: 106.8229 });

    await page.route("**/api/ai/analyze-food", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          analysis: {
            title: "Paket Roti & Pastry Surplus Layak Konsumsi",
            category: "bakery",
            estimatedPortions: 35,
            estimatedWeightKg: 10.5,
            storageTier: "ambient",
            recommendedSafeWindowHours: 6,
            allergenTags: ["gluten", "susu"],
            confidence: "medium",
          },
          mode: "heuristic_fallback",
          model: "heuristic-v1",
          fallbackReason: "missing_api_key",
        }),
      });
    });

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/demo", { waitUntil: "networkidle" });
    await expect(page.getByTestId("demo-tab-ai")).toHaveAttribute("aria-selected", "true");

    // 1) AI Photo-to-Listing with honest heuristic fallback & Apply to Form
    await page.getByTestId("listing-photo-input").setInputFiles({
      name: "croissant-braga.png",
      mimeType: "image/png",
      buffer: TRANSPARENT_PNG_1X1,
    });

    const analyzeBtn = page.getByTestId("ai-analyze-photo-btn");
    await expect(analyzeBtn).toBeVisible();
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const imgs = Array.from(document.querySelectorAll("img"));
          return imgs.length > 0 && imgs.every((img) => img.complete && img.naturalWidth > 0);
        }),
      )
      .toBe(true);
    await analyzeBtn.click();

    await expect(page.getByTestId("ai-analysis-result")).toBeVisible();
    await expect(page.getByTestId("ai-analysis-mode-badge")).toContainText(/Estimasi lokal/i);

    await page.getByTestId("ai-apply-result-btn").click();
    await expect(page.locator("#title")).toHaveValue("Paket Roti & Pastry Surplus Layak Konsumsi");
    await expect(page.locator("#quantityPortions")).toHaveValue("35");
    await expect(page.locator("#weightKg")).toHaveValue("10.5");
    await expect(page.locator("#safetyNotes")).toHaveValue(/gluten, susu/i);

    // 2) Switch to Courier & Claims tab: WhatsApp URL, QR Scanner Modal (manual fallback), POD Geofence & ETA
    await page.getByTestId("demo-tab-courier").click();

    const waClaimLink = page.getByTestId(
      "whatsapp-coordinate-claim-cccc1111-1111-4111-8111-111111111101",
    );
    await expect(waClaimLink).toBeVisible();
    const waHref = await waClaimLink.getAttribute("href");
    expect(waHref).toMatch(/^https:\/\/wa\.me\/6281511223344\?text=/);
    const decodedWaText = decodeURIComponent((waHref ?? "").split("?text=")[1] ?? "");
    expect(decodedWaText).toContain("PR-A1B2C3");
    expect(decodedWaText).toContain("Nasi Box Banquet & Ayam Panggang Menteng");
    expect(decodedWaText).toContain("https://www.google.com/maps/dir/?api=1&destination=");

    // Open QR Scanner modal and apply manual fallback code PR-X9Y8Z7
    await page.getByTestId("open-qr-scanner-code-cccc1111-1111-4111-8111-111111111102").click();
    const qrModal = page.getByTestId("qr-scanner-modal");
    await expect(qrModal).toBeVisible();
    await page.getByTestId("qr-modal-manual-input").fill("x9y8z7");
    await page.getByTestId("qr-modal-apply-btn").click();
    await expect(qrModal).not.toBeVisible();
    await expect(
      page.getByTestId("handover-code-input-code-cccc1111-1111-4111-8111-111111111102"),
    ).toHaveValue("PR-X9Y8Z7");

    // Geofenced POD verification (mocked geolocation matches target -6.2022, 106.8229 -> <= 250 m)
    await page.getByTestId("pod-photo-input-cccc1111-1111-4111-8111-111111111103").setInputFiles({
      name: "pod-handover.png",
      mimeType: "image/png",
      buffer: TRANSPARENT_PNG_1X1,
    });
    await expect(
      page.getByTestId("pod-geofence-badge-cccc1111-1111-4111-8111-111111111103"),
    ).toContainText(/Lokasi Terverifikasi/i);

    // Courier Route & ETA telemetry visible
    await expect(page.getByTestId("route-eta-distance").first()).toContainText("2.8 km");
    await expect(page.getByTestId("route-eta-duration").first()).toContainText("8 menit");

    // 3) Switch to ESG PDF tab and verify both single & summary PDF downloads
    await page.getByTestId("demo-tab-esg").click();

    const singleDownloadPromise = page.waitForEvent("download");
    await page.getByTestId("download-esg-cert-dddd1111-1111-4111-8111-111111111101").click();
    const singleDownload = await singleDownloadPromise;
    expect(singleDownload.suggestedFilename()).toBe("PanganRescue-ESG-PR-ESG101.pdf");
    const singlePath = await singleDownload.path();
    expect(singlePath).not.toBeNull();
    if (singlePath) {
      const pdfBytes = await fs.readFile(singlePath);
      expect(pdfBytes.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    }

    const summaryDownloadPromise = page.waitForEvent("download");
    await page.getByTestId("download-esg-summary-btn").click();
    const summaryDownload = await summaryDownloadPromise;
    expect(summaryDownload.suggestedFilename()).toMatch(
      /^PanganRescue-ESG-Summary-\d{4}-\d{2}-\d{2}\.pdf$/,
    );
    const summaryPath = await summaryDownload.path();
    expect(summaryPath).not.toBeNull();
    if (summaryPath) {
      const pdfBytes = await fs.readFile(summaryPath);
      expect(pdfBytes.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    }

    expect(errors).toEqual([]);
  });

  test("/engineering showcases live /api/health telemetry, executes 2-request concurrency simulation (200 + 409), and switches ID | EN", async ({
    page,
    request,
  }) => {
    const errors = await setupDeterministicPage(page);
    await page.setViewportSize({ width: 1280, height: 900 });

    // Verify /api/health endpoint directly (zero PII, rate limit headers)
    const healthRes = await request.get("/api/health");
    expect(healthRes.status()).toBe(200);
    expect(healthRes.headers()["x-ratelimit-limit"]).toBeTruthy();
    const healthJson = (await healthRes.json()) as {
      status?: string;
      database?: { activeListingsCount?: number };
      features?: { geofencePod?: { maxRadiusMeters?: number } };
    };
    expect(healthJson.status).toBe("healthy");
    expect(healthJson.database?.activeListingsCount).toBeGreaterThan(0);
    expect(healthJson.features?.geofencePod?.maxRadiusMeters).toBe(250);

    await page.goto("/engineering", { waitUntil: "networkidle" });

    await expect(
      page.getByRole("heading", { level: 1, name: /Etalase Rekayasa Interaktif/i }),
    ).toBeVisible();
    await expect(page.getByTestId("engineering-telemetry-section")).toBeVisible();
    await expect(page.getByTestId("engineering-security-layers")).toBeVisible();

    // Run live 2-request concurrency simulation via button click
    const simButton = page.getByTestId("run-concurrency-sim-btn");
    await expect(simButton).toContainText(/Jalankan Simulasi 2 Klaim Bersamaan/i);
    await simButton.click();

    const reqACard = page.getByTestId("sim-result-request-a");
    const reqBCard = page.getByTestId("sim-result-request-b");
    const invariantsPanel = page.getByTestId("sim-invariants");

    await expect(reqACard).toBeVisible({ timeout: 10_000 });
    await expect(reqBCard).toBeVisible({ timeout: 10_000 });
    await expect(reqACard).toContainText("200 OK — Lock Acquired");
    await expect(reqBCard).toContainText("409 Conflict — Double Claim Prevented");
    await expect(invariantsPanel).toContainText(/INVARIANT TERPENUHI/i);

    // Bilingual toggle updates headings & button smoothly
    await page.getByTestId("lang-en").click();
    await expect(
      page.getByRole("heading", { level: 1, name: /Interactive Engineering Showcase/i }),
    ).toBeVisible();
    await expect(simButton).toContainText(/Run 2-Request Concurrency Simulation/i);
    await page.getByTestId("lang-id").click();

    const cspViolations = await page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    expect(cspViolations).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("Security Headers & Zero CSP Violations across /, /rescue, /register, and /engineering", async ({
    page,
  }) => {
    const errors = await setupDeterministicPage(page);
    await page.setViewportSize({ width: 1280, height: 850 });

    for (const route of ["/", "/rescue", "/register", "/engineering"] as const) {
      const response = await page.goto(route, { waitUntil: "domcontentloaded" });
      expect(response, `Expected valid HTTP response for ${route}`).not.toBeNull();
      const headers = response!.headers();

      expect(headers["x-content-type-options"]).toBe("nosniff");
      expect(headers["x-frame-options"]).toBe("DENY");
      expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
      expect(headers["permissions-policy"]).toContain("camera=(self)");
      expect(headers["permissions-policy"]).toContain("geolocation=(self)");
      expect(headers["content-security-policy"]).toContain("default-src 'self'");
      expect(headers["content-security-policy"]).toContain("tiles.openfreemap.org");
      expect(headers["content-security-policy"]).toContain("basemaps.cartocdn.com");
      expect(headers["content-security-policy"]).toContain("supabase.co");

      if (route === "/rescue")
        await page.getByTestId("mobile-view-toggle").getByRole("button").last().click();
      if (route === "/" || route === "/rescue") {
        await expect(page.locator('[data-testid="rescue-map-region"] canvas').first()).toBeVisible({
          timeout: 15_000,
        });
      }
      if (route === "/register") {
        await expect(page.locator('[data-testid="register-pin-map"] canvas').first()).toBeVisible({
          timeout: 15_000,
        });
      }

      const cspViolations = await page.evaluate(
        () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
      );
      expect(
        cspViolations,
        `Unexpected CSP violations on ${route}: ${cspViolations.join("; ")}`,
      ).toEqual([]);
    }

    expect(errors).toEqual([]);
  });
});
