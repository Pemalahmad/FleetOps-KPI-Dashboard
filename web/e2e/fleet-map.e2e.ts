import { expect, test } from "@playwright/test";
import * as XLSX from "xlsx";

test("GPS imports keep the latest fix and show its reported accuracy", async ({ page, baseURL }) => {
  const origins = new Set<string>();
  page.on("request", (request) => {
    if (/^https?:/.test(request.url())) origins.add(new URL(request.url()).origin);
  });
  await page.goto("/fleet-map/");
  const route = page.getByRole("group", { name: "GCC vehicle location map" });
  await expect(route.locator("path[data-gcc]")).toHaveCount(6);
  const inputs = [
    "vehicle_id,latitude,longitude,recorded_at,accuracy_m",
    "GPS-001,24.7136,46.6753,2025-01-15T09:30:00+03:00,18",
    "GPS-001,24.7,46.6,2025-01-15T06:20:00Z,3",
    "GPS-002,25.2854,51.531,2025-01-15T06:00:00Z,",
    "INVALID,95,54,2025-01-15T06:00:00Z,10",
    "NO-ZONE,24,54,2025-01-15T06:00:00,10",
    "INVALID-DAY,24,54,2025-02-30T06:00:00Z,10",
  ].join("\n");
  const file = page.getByLabel("Import GPS file");
  await file.setInputFiles({ name: "positions.csv", mimeType: "text/csv", buffer: Buffer.from(inputs) });
  await expect(page.getByRole("status").filter({ hasText: /2 vehicles · 3 valid fixes read · 3 rows rejected/ })).toBeVisible();
  await expect(page.getByText("24.713600, 46.675300")).toBeVisible();
  await expect(page.getByText("± 18 m reported")).toBeVisible();
  await page.getByRole("button", { name: "Centre on fix" }).click();
  await expect(route.locator(".gis-accuracy")).toHaveCount(1);
  await page.getByRole("button", { name: "Replay last movement" }).click();
  await expect(route.locator(".gis-track")).toHaveCount(1);
  await expect(route.locator("animateTransform")).toHaveCount(1);

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ["vehicle_id", "latitude", "longitude", "recorded_at", "accuracy_m"],
    ["GPS-001", 24.72, 46.68, "2025-01-15T06:31:00Z", 9],
  ]), "Positions");
  await file.setInputFiles({
    name: "update.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }),
  });
  await expect(page.getByText("± 9 m reported")).toBeVisible();
  await page.getByRole("button", { name: "GPS-002 Stale", exact: true }).click();
  await expect(page.getByText("Not reported", { exact: true })).toBeVisible();
  await expect(route.locator(".gis-accuracy")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("No fixes imported.")).toBeVisible();
  expect([...origins]).toEqual([new URL(baseURL!).origin]);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`GPS simulation moves vehicles while zoomed in in ${colorScheme} mode`, async ({ browser, baseURL }) => {
    const page = await browser.newPage({ baseURL, colorScheme, reducedMotion: "no-preference" });
    try {
      await page.goto("/fleet-map/");
      await expect(page.getByRole("button", { name: "Dark mode", exact: true })).toHaveAttribute("aria-pressed", String(colorScheme === "dark"));
      await page.getByRole("button", { name: "Start GPS simulation" }).click();
      const map = page.getByRole("group", { name: "GCC vehicle location map" });
      await expect(map.locator("[data-fix]")).toHaveCount(3);
      const viewport = await map.getAttribute("viewBox");
      expect(Number(viewport?.split(" ")[2])).toBeLessThan(.03);
      const marker = map.getByRole("button", { name: "Select SIM-01 on map" }).locator(".gis-marker");
      const start = await marker.boundingBox();
      expect(start).not.toBeNull();
      await expect.poll(async () => Math.abs((await marker.boundingBox())!.y - start!.y)).toBeGreaterThan(5);
      await expect(map).toHaveAttribute("viewBox", viewport!);
      await page.getByRole("button", { name: "Pause simulation" }).click();
      await expect(page.getByText("Simulated GPS · paused · Riyadh")).toBeVisible();
      const position = marker.locator("..");
      const paused = await position.getAttribute("style");
      await page.getByRole("button", { name: "Resume simulation" }).click();
      await expect(position).not.toHaveAttribute("style", paused!);
      await page.getByRole("button", { name: "Exit simulation" }).click();
      await expect(map.locator("[data-fix]")).toHaveCount(0);
    } finally {
      await page.close();
    }
  });
}
