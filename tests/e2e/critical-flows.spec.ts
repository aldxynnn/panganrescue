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

  await page.route("https://*.basemaps.cartocdn.com/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "image/png",
      body: TRANSPARENT_PNG_1X1,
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
  test("Landing page (/) defaults to Indonesian, renders live/demo impact metrics and CTAs with zero console errors", async ({
    page,
  }) => {
    const errors = await setupDeterministicPage(page);
    await page.goto("/", { waitUntil: "networkidle" });

    await expect(page.locator("html")).toHaveAttribute("lang", "id");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /Salurkan surplus pangan layak sebelum batas waktu habis/i,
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

    const rescueCta = page.getByRole("link", { name: /Buka Peta Penyelamatan/i }).first();
    const impactCta = page.getByRole("link", { name: /Lihat Laporan Dampak/i }).first();
    await expect(rescueCta).toHaveAttribute("href", "/rescue");
    await expect(impactCta).toHaveAttribute("href", "/impact");

    await expect(page.locator('[data-testid="rescue-map-region"] canvas').first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("3 mendesak aktif")).toBeVisible();
    await expect(page.getByText("Nasi Box Banquet & Ayam Panggang Menteng").first()).toBeVisible();

    // Corridor tab filters live MapLibre preview smoothly (including Bandung)
    await page.getByRole("button", { name: "Bandung", exact: true }).click();
    await expect(page.getByText("Roti Tawar Gandum & Croissant Sore Braga").first()).toBeVisible();

    expect(errors).toEqual([]);
  });

  test("Bilingual ID | EN toggle switches copy cleanly, persists across navigation & reload, and causes zero errors", async ({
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
        name: /Redistribute safe surplus food before the clock hits zero/i,
      }),
    ).toBeVisible();

    // Persists across route navigation & reload
    await page.goto("/rescue", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { level: 1, name: /Live Surplus Rescue Map/i }),
    ).toBeVisible();

    await page.reload({ waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { level: 1, name: /Live Surplus Rescue Map/i }),
    ).toBeVisible();
    await expect(page.getByTestId("lang-en")).toHaveAttribute("aria-pressed", "true");

    // Switch back to ID
    await page.getByTestId("lang-id").click();
    await expect(
      page.getByRole("heading", { level: 1, name: /Peta Penyelamatan Surplus Langsung/i }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "id");

    expect(errors).toEqual([]);
  });

  test("Public /rescue renders split-screen MapLibre map + live feed and filters by urgency & storage", async ({
    page,
  }) => {
    const errors = await setupDeterministicPage(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/rescue", { waitUntil: "domcontentloaded" });

    const mapCanvas = page.locator('[data-testid="rescue-map-region"] canvas').first();
    await expect(mapCanvas).toBeVisible({ timeout: 15_000 });

    const firstFeedHeading = page.getByRole("heading", { level: 2 }).first();
    await expect(firstFeedHeading).toBeVisible();

    const mapBox = await mapCanvas.boundingBox();
    const feedBox = await firstFeedHeading.boundingBox();
    expect(mapBox).not.toBeNull();
    expect(feedBox).not.toBeNull();
    if (mapBox && feedBox) {
      expect(mapBox.x).toBeLessThan(feedBox.x);
    }

    // Filter by Urgency -> Critical (< 2 jam tersisa)
    await page.locator("#rescueUrgencyFilter").click();
    await page.getByRole("option", { name: /Kritis/i }).click();

    const criticalHeadings = page.locator("h2");
    await expect(criticalHeadings.first()).toBeVisible();
    const countAfterUrgency = await criticalHeadings.count();
    expect(countAfterUrgency).toBeGreaterThan(0);
    expect(countAfterUrgency).toBeLessThan(6);

    // Reset urgency and filter by Storage -> Frozen (Beku)
    await page.locator("#rescueUrgencyFilter").click();
    await page.getByRole("option", { name: /Semua Jendela Aktif/i }).click();

    await page.locator("#rescueStorageFilter").click();
    await page.getByRole("option", { name: /Beku/i }).click();

    await expect(page.getByText(/Rendang Sapi Beku/i).first()).toBeVisible();
    await expect(page.locator("h2")).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test("Public /rescue hydrates SSR initialListings immediately without skeleton lock even when client refetch is slow", async ({
    page,
  }) => {
    const errors = await setupDeterministicPage(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // Hold client /api/listings/nearby refetch open to prove SSR initialListings render immediately
    await page.route("**/api/listings/nearby**", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 4000));
      await route.continue();
    });

    await page.goto("/rescue", { waitUntil: "domcontentloaded" });

    // Feed card should appear immediately from SSR initialData (not stuck on 4 loading skeletons)
    await expect(
      page.getByRole("button", { name: "Nasi Box Banquet & Ayam Panggang Menteng" }),
    ).toBeVisible({ timeout: 2500 });

    // Client buttons like ID | EN toggle remain immediately responsive
    await page.getByTestId("lang-en").click();
    await expect(
      page.getByRole("heading", { level: 1, name: /Live Surplus Rescue Map/i }),
    ).toBeVisible();
    await page.getByTestId("lang-id").click();
    await expect(
      page.getByRole("heading", { level: 1, name: /Peta Penyelamatan Surplus Langsung/i }),
    ).toBeVisible();

    expect(errors).toEqual([]);
  });

  test("Public /rescue mobile (390x844) supports Map/List toggle with zero horizontal overflow", async ({
    page,
  }) => {
    const errors = await setupDeterministicPage(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/rescue", { waitUntil: "domcontentloaded" });

    const toggleGroup = page.getByTestId("mobile-view-toggle");
    const mapToggle = toggleGroup.getByRole("button").nth(0);
    const listToggle = toggleGroup.getByRole("button").nth(1);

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

      for (const route of ["/", "/rescue", "/impact", "/login", "/register"] as const) {
        await page.goto(route, { waitUntil: "domcontentloaded" });
        if (route === "/rescue") {
          await expect(
            page.locator('[data-testid="rescue-map-region"] canvas').first(),
          ).toBeVisible({ timeout: 15_000 });
          await expectNoHorizontalOverflow(
            page,
            `${route} map (${viewport.width}x${viewport.height})`,
          );
          await page.getByTestId("mobile-view-toggle").getByRole("button").nth(1).click();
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

  test("Public /impact renders KPI cards, Recharts charts, and anonymized rescues with zero PII", async ({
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

    await expect(page.getByText(/Penyelamatan Terverifikasi Terbaru/i)).toBeVisible();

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

  test("Quick Demo Account panel on /login prefills credentials for all 4 seeded roles", async ({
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
      await expect(passwordInput).toHaveValue("PanganDemo2026!");
    }

    expect(errors).toEqual([]);
  });

  test("Unauthenticated /dashboard redirects to /login while protected APIs return JSON 401", async ({
    page,
    request,
  }) => {
    const errors = await setupDeterministicPage(page);

    await page.goto("/dashboard", { waitUntil: "networkidle" });
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("heading", { name: /Masuk ke PanganRescue/i })).toBeVisible();

    for (const endpoint of ["/api/auth/me", "/api/admin/organizations"]) {
      const response = await request.get(endpoint, { maxRedirects: 0 });
      expect(response.status()).toBe(401);
      expect(response.headers()["content-type"]).toContain("application/json");
      const body = (await response.json()) as { error?: { code?: string } };
      expect(body.error?.code).toBe("UNAUTHORIZED");
    }

    expect(errors).toEqual([]);
  });
});
