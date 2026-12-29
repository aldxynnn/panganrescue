import { test, expect } from "@playwright/test";
for (const width of [375, 1440]) {
  test("isolated role simulation at " + width, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 820 });
    await page.goto("/login");
    await page.getByRole("link", { name: "Coba tanpa daftar" }).click();
    await expect(page).toHaveURL(/\/coba$/);
    const requests: string[] = [];
    page.on("request", (r) => {
      const url = new URL(r.url());
      if (url.origin !== baseURL || r.method() !== "GET" || url.pathname.startsWith("/api/"))
        requests.push(url.pathname);
    });
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const fits = async () =>
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
    await fits();
    await button("Donatur").click();
    await button("Buah segar").click();
    const input = page.getByRole("spinbutton");
    await input.fill("101");
    await button("Terbitkan donasi").click();
    await expect(page.getByRole("article")).toHaveCount(0);
    await input.fill("37");
    await button("Terbitkan donasi").click();
    const batch = page.getByRole("article").filter({ hasText: "37 porsi" });
    await expect(batch).toContainText("Dapur Kita");
    await fits();
    await button("Lanjut sebagai Penerima").click();
    await batch.getByText("Klaim donasi").click();
    await expect(batch).toContainText("Menunggu kurir");
    await fits();
    await button("Lanjut sebagai Kurir").click();
    for (const label of ["Ambil tugas", "Konfirmasi jemput", "Konfirmasi tiba"])
      await batch.getByText(label).click();
    await expect(batch).toContainText("Terkirim");
    await fits();
    await button("Lanjut sebagai Admin").click();
    await expect(page.getByText("Porsi terkirim · 37")).toBeVisible();
    await button("Verifikasi").first().click();
    await expect(button("Verifikasi")).toBeDisabled();
    await button("Minta revisi").click();
    await expect(page.getByText("Revisi diminta")).toBeVisible();
    await fits();
    await button("Ganti peran").click();
    await button("Donatur").click();
    await expect(batch).toContainText("Terkirim");
    page.once("dialog", (dialog) => dialog.accept());
    await button("Ulangi").click();
    await button("Admin").click();
    await expect(page.getByText("Porsi terkirim · 0")).toBeVisible();
    await button("Verifikasi").first().click();
    await page.getByTestId("lang-en").click();
    await expect(page.getByText("Verified", { exact: true })).toBeVisible();
    await page.reload();
    await button("Admin").click();
    await expect(button("Verify")).toHaveCount(2);
    expect(requests).toEqual([]);
  });
}
