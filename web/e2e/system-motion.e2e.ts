import { expect, test } from "@playwright/test";

test("the architecture trace can replay after the first run finishes", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/system/");
  const trace = page.getByRole("button", { name: "Trace data flow" });
  const particles = page.locator(".sys-trace");
  const hasVisibleParticle = () => particles.evaluateAll((items) =>
    items.some((item) => Number(getComputedStyle(item).opacity) > 0),
  );

  for (let play = 0; play < 2; play++) {
    await trace.click();
    await expect.poll(hasVisibleParticle).toBe(true);
    await expect.poll(hasVisibleParticle).toBe(false);
  }

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(trace).toHaveCount(0);
  await expect(particles).toHaveCount(0);
  await expect(page.getByRole("img", { name: /Architecture of a hosted fleet platform/ })).toBeVisible();
});
