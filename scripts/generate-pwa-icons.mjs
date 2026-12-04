import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const ICONS_DIR = path.resolve(process.cwd(), "public", "icons");
const SVG_PATH = path.join(ICONS_DIR, "icon.svg");

async function main() {
  const svgMarkup = fs.readFileSync(SVG_PATH, "utf8");
  const browser = await chromium.launch();

  try {
    // 1. Standard transparent-corner PNG icons (192x192 & 512x512)
    for (const size of [192, 512]) {
      const page = await browser.newPage({
        viewport: { width: size, height: size },
        deviceScaleFactor: 1,
      });

      await page.setContent(`
        <!doctype html>
        <html>
          <body style="margin:0;padding:0;background:transparent;width:${size}px;height:${size}px;overflow:hidden;display:flex;align-items:center;justify-content:center;">
            <div style="width:${size}px;height:${size}px;">${svgMarkup}</div>
          </body>
        </html>
      `);

      await page.screenshot({
        path: path.join(ICONS_DIR, `icon-${size}.png`),
        omitBackground: true,
      });
      await page.close();
    }

    // 2. Maskable 512x512 icon (full-bleed #0F5132 canvas with mark scaled to 76% safe zone)
    const maskablePage = await browser.newPage({
      viewport: { width: 512, height: 512 },
      deviceScaleFactor: 1,
    });

    await maskablePage.setContent(`
      <!doctype html>
      <html>
        <body style="margin:0;padding:0;background:#0F5132;width:512px;height:512px;overflow:hidden;display:flex;align-items:center;justify-content:center;">
          <div style="width:388px;height:388px;">${svgMarkup}</div>
        </body>
      </html>
    `);

    await maskablePage.screenshot({
      path: path.join(ICONS_DIR, "icon-maskable-512.png"),
      omitBackground: false,
    });
    await maskablePage.close();

    console.log(
      "Generated PWA icons in public/icons/: icon-192.png, icon-512.png, icon-maskable-512.png",
    );
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
