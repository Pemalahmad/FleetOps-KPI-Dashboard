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
  await expect(page.getByRole("group", { name: /Architecture of a hosted fleet platform/ })).toBeVisible();
});

test("architecture nodes highlight their direct connections and open the matching procedure", async ({ page }) => {
  await page.goto("/system/");
  const diagram = page.getByRole("group", { name: "Architecture of a hosted fleet platform" });
  const balancer = diagram.getByRole("button", { name: "Load balancer", exact: true });
  await balancer.click();
  await expect(balancer).toHaveAttribute("aria-pressed", "true");
  await expect(diagram.locator('path.sys-wire[data-direction="incoming"]')).toHaveCount(2);
  await expect(diagram.locator('path.sys-wire[data-direction="outgoing"]')).toHaveCount(3);

  const details = page.getByRole("region", { name: "Selected node connections" });
  await expect(details.getByRole("button", { name: "DNS", exact: true })).toBeVisible();
  await details.getByRole("button", { name: "Garage API", exact: true }).click();
  const garage = diagram.getByRole("button", { name: "Garage API", exact: true });
  await expect(garage).toBeFocused();
  await expect(garage).toHaveAttribute("aria-pressed", "true");

  const reporting = diagram.getByRole("button", { name: "Reports API", exact: true });
  await reporting.focus();
  await page.keyboard.press("Space");
  await expect(reporting).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Architecture node").selectOption("api1");
  await details.getByRole("link", { name: /SOP-09/ }).click();
  await expect(page).toHaveURL(/#SOP-09$/);
  await expect(page.getByRole("tab", { name: "Doctrine & SOPs", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#SOP-09")).toBeInViewport({ timeout: 90_000 });
  await expect(page.getByRole("heading", { name: "Vehicle damage escalation and controlled return", exact: true })).toBeVisible();
});
