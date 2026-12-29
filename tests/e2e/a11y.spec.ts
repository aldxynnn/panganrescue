import AxeBuilder from "@axe-core/playwright";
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

async function stubMapTiles(page: Page) {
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

  await page.route("**/api/route-eta**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        route: {
          distanceKm: 2.8,
          durationMinutes: 8,
          coordinates: [
            [106.8342, -6.1823],
            [106.8229, -6.2022],
          ],
          source: "haversine_fallback",
        },
        cached: false,
      }),
    });
  });
}

test.describe("WCAG 2.1 AA Accessibility Audit", () => {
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
    "/demo",
    "/offline",
  ] as const) {
    test(`Page ${route} has zero critical or serious axe-core violations`, async ({ page }) => {
      await stubMapTiles(page);
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(route, { waitUntil: "domcontentloaded" });

      if (route === "/rescue")
        await page.getByTestId("mobile-view-toggle").getByRole("button").nth(1).click();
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

      if (route === "/impact") {
        await expect(page.locator("svg.recharts-surface").first()).toBeVisible({
          timeout: 10_000,
        });
      }

      const builder = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]);
      if (route === "/" || route === "/rescue" || route === "/register" || route === "/demo") {
        builder.exclude(".maplibregl-map");
      }

      const results = await builder.analyze();
      const blocking = results.violations.filter(
        (v) => v.impact === "critical" || v.impact === "serious",
      );

      expect(
        blocking,
        `Accessibility violations on ${route}: ${JSON.stringify(blocking, null, 2)}`,
      ).toEqual([]);
    });
  }

  test("/demo Courier/QR modal and ESG tabs pass WCAG 2.1 AA with zero critical/serious violations", async ({
    page,
  }) => {
    await stubMapTiles(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/demo", { waitUntil: "domcontentloaded" });

    for (const tab of ["courier", "esg"] as const) {
      await page.getByTestId(`demo-tab-${tab}`).click();
      await expect(page.getByTestId(`demo-tab-${tab}`)).toHaveAttribute("aria-selected", "true");
      // Wait for Tailwind transition-colors (150ms) to settle before axe contrast audit
      await page.waitForTimeout(250);
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa"])
        .exclude(".maplibregl-map")
        .analyze();
      const blocking = results.violations.filter(
        (v) => v.impact === "critical" || v.impact === "serious",
      );
      expect(
        blocking,
        `Accessibility violations on /demo (${tab}): ${JSON.stringify(blocking, null, 2)}`,
      ).toEqual([]);
    }

    // Also audit the QR Scanner Modal while open
    await page.getByTestId("demo-tab-courier").click();
    await page.getByTestId("open-qr-scanner-code-cccc1111-1111-4111-8111-111111111102").click();
    await expect(page.getByTestId("qr-scanner-modal")).toBeVisible();
    const modalResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .exclude(".maplibregl-map")
      .analyze();
    const modalBlocking = modalResults.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    expect(
      modalBlocking,
      `Accessibility violations on QR Scanner Modal: ${JSON.stringify(modalBlocking, null, 2)}`,
    ).toEqual([]);
  });

  test("/engineering after running concurrency simulation passes WCAG 2.1 AA with zero critical/serious violations", async ({
    page,
  }) => {
    await stubMapTiles(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/engineering", { waitUntil: "networkidle" });

    await page.getByTestId("run-concurrency-sim-btn").click();
    await expect(page.getByTestId("sim-result-request-a")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("sim-result-request-b")).toBeVisible({ timeout: 10_000 });

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    expect(
      blocking,
      `Accessibility violations on /engineering (post-simulation): ${JSON.stringify(blocking, null, 2)}`,
    ).toEqual([]);
  });
});
