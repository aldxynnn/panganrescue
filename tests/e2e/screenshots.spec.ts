import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR = path.resolve(process.cwd(), "docs", "screenshots");

test.describe("Portfolio Product Screenshots (Real Map Tiles)", () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test("captures landing, rescue-map-desktop, impact-dashboard, engineering-showcase, and rescue-mobile", async ({
    browser,
  }) => {
    test.setTimeout(120_000);

    // 1. Landing Desktop (1440x900 @ 2x with real OpenFreeMap/CARTO corridor tiles)
    const desktopCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
    });
    const desktopPage = await desktopCtx.newPage();
    await desktopPage.goto("/", { waitUntil: "domcontentloaded" });
    await expect(
      desktopPage.locator('[data-testid="rescue-map-region"] canvas').first(),
    ).toBeVisible({ timeout: 20_000 });
    await Promise.race([
      desktopPage.waitForLoadState("networkidle"),
      desktopPage.waitForTimeout(6000),
    ]);
    await desktopPage.evaluate(() => document.fonts.ready);
    await desktopPage.waitForTimeout(2500);
    await desktopPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "landing-desktop.png"),
      fullPage: true,
      animations: "disabled",
    });

    // 2. Rescue Map Desktop (1440x900 @ 2x with real OpenFreeMap/CARTO tiles & active marker clustering)
    await desktopPage.goto("/rescue", { waitUntil: "domcontentloaded" });
    await desktopPage.getByTestId("mobile-view-toggle").getByRole("button").last().click();
    await expect(
      desktopPage.locator('[data-testid="rescue-map-region"] canvas').first(),
    ).toBeVisible({ timeout: 20_000 });
    await Promise.race([
      desktopPage.waitForLoadState("networkidle"),
      desktopPage.waitForTimeout(6000),
    ]);
    // Select 25 km radius so Jakarta/Tangerang corridor markers cluster visibly on the vector map
    const radius25Btn = desktopPage.getByRole("button", { name: "25 km" });
    if (await radius25Btn.isVisible().catch(() => false)) {
      await radius25Btn.click();
      await Promise.race([
        desktopPage.waitForLoadState("networkidle"),
        desktopPage.waitForTimeout(4000),
      ]);
    }
    await desktopPage.waitForTimeout(2500);
    await desktopPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "rescue-map-desktop.png"),
      fullPage: false,
      animations: "disabled",
    });

    // 3. Impact Dashboard (1440x900 @ 2x)
    await desktopPage.goto("/impact", { waitUntil: "networkidle" });
    await expect(desktopPage.locator("svg.recharts-surface").first()).toBeVisible({
      timeout: 15_000,
    });
    await desktopPage.waitForTimeout(1000);
    await desktopPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "impact-dashboard.png"),
      fullPage: true,
      animations: "disabled",
    });

    // 4. Interactive Engineering Showcase (1440x900 @ 2x) AFTER race condition simulation
    await desktopPage.goto("/engineering", { waitUntil: "networkidle" });
    await expect(desktopPage.getByTestId("engineering-health-status")).toBeVisible({
      timeout: 15_000,
    });
    await desktopPage.getByTestId("run-concurrency-sim-btn").click();
    await expect(desktopPage.getByTestId("sim-result-request-a")).toBeVisible({
      timeout: 15_000,
    });
    await expect(desktopPage.getByTestId("sim-result-request-b")).toBeVisible({
      timeout: 15_000,
    });
    await desktopPage.waitForTimeout(800);
    await desktopPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "engineering-showcase.png"),
      fullPage: true,
      animations: "disabled",
    });
    await desktopCtx.close();

    // 5. Rescue Mobile (390x844 @ 2x with real map tiles)
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
    });
    const mobilePage = await mobileCtx.newPage();
    await mobilePage.goto("/rescue", { waitUntil: "domcontentloaded" });
    await mobilePage.getByTestId("mobile-view-toggle").getByRole("button").last().click();
    await expect(
      mobilePage.locator('[data-testid="rescue-map-region"] canvas').first(),
    ).toBeVisible({ timeout: 20_000 });
    await Promise.race([
      mobilePage.waitForLoadState("networkidle"),
      mobilePage.waitForTimeout(6000),
    ]);
    await mobilePage.waitForTimeout(2500);
    await mobilePage.evaluate(() => {
      const toggle = document.querySelector('[data-testid="mobile-view-toggle"]');
      const header = document.querySelector("header");
      if (toggle) {
        const headerHeight = header ? header.getBoundingClientRect().height : 112;
        const targetTop = toggle.getBoundingClientRect().top + window.scrollY - headerHeight - 10;
        window.scrollTo({ top: Math.max(0, targetTop), behavior: "instant" });
      }
    });
    await mobilePage.waitForTimeout(400);
    await mobilePage.screenshot({
      path: path.join(SCREENSHOT_DIR, "rescue-mobile.png"),
      fullPage: false,
      animations: "disabled",
    });
    await mobileCtx.close();
  });
});
