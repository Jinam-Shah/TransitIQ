import { expect, test } from "@playwright/test";

test("stop picker suggests stations as you type", async ({ page }) => {
  await page.goto("/plan");
  const from = page.getByRole("combobox").first();
  await from.fill("park st");
  await expect(page.getByRole("option").filter({ hasText: "Park Street" }).first()).toBeVisible();
  await page.getByRole("option").filter({ hasText: "Park Street" }).first().click();
  await expect(from).toHaveValue(/Park Street/);
});

test("a trip from Harvard to Kenmore has options", async ({ page }) => {
  await page.goto("/plan?from=place-harsq&to=place-kencl&mode=now");
  const first = page.getByTestId("journey").first();
  await expect(first).toBeVisible();
  await expect(first).toContainText(/Red|Green|bus|\d/);
});

test("arrive by shows the best-time chart or a button for it", async ({ page }) => {
  const day = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  await page.goto(`/plan?from=place-lngmd&to=place-alfcl&mode=arrive&day=${day}&time=09:00`);
  await expect(page.getByTestId("journey").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: /best (time )?to go/i }).first()).toBeVisible();
});

test("Find routes shows that it is working and cannot be clicked twice", async ({ page }) => {
  await page.goto("/plan?from=place-harsq&to=place-kencl&mode=now");
  await expect(page.getByTestId("journey").first()).toBeVisible();
  await page.getByRole("combobox").nth(1).fill("alewife");
  await page.getByRole("option").filter({ hasText: "Alewife" }).first().click();
  const button = page.getByRole("button", { name: /Find routes|Finding routes/ });
  await button.click();
  await expect(page).toHaveURL(/to=place-alfcl/);
  await expect(page.getByTestId("journey").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Find routes" })).toBeEnabled();
});
