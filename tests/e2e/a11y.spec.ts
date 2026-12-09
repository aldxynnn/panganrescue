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
}

test.describe("WCAG 2.1 AA Accessibility Audit", () => {
  for (const route of [
    "/",
    "/rescue",
    "/impact",
    "/privacy",
    "/login",
    "/register",
    "/forgot-password",
    "/reset-password",
  ] as const) {
    test(`Page ${route} has zero critical or serious axe-core violations`, async ({ page }) => {
      await stubMapTiles(page);
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(route, { waitUntil: "domcontentloaded" });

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
      if (route === "/" || route === "/rescue" || route === "/register") {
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
});
