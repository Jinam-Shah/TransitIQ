import { expect, test } from "@playwright/test";

const password = process.env.E2E_DEMO_PASSWORD;

test.describe("demo account: My trips", () => {
  test.skip(!password, "set E2E_DEMO_PASSWORD to test signing in");

  test("save, export and delete a trip; Commute Guard is off for the demo", async ({ page }) => {
    await page.goto("/api/auth/signin?callbackUrl=/commutes");
    await page.getByLabel(/Demo password/).fill(password!);
    await page.getByRole("button", { name: /demo account/i }).click();
    await page.waitForURL(/\/commutes/);
    await expect(page.getByRole("heading", { name: "Commute Guard" })).toBeVisible();
    await expect(page.getByText("shared demo account")).toBeVisible();

    const name = `E2E ${Date.now()}`;
    await page.goto("/commutes?origin=place-harsq&destination=place-kencl#add");
    await page.getByPlaceholder("Work, Gym, Temple…").fill(name);
    const save = page.getByRole("button", { name: "Save trip" });
    await save.click();
    await save.click({ force: true, timeout: 2000 }).catch(() => {}); // an impatient second click
    await expect(page.getByText("Trip saved to My trips.")).toBeVisible(); // the toast
    await expect(page.getByText(name)).toHaveCount(1); // saved once

    const exported = await page.request.get("/api/commutes/export");
    expect(exported.ok()).toBeTruthy();
    expect(await exported.text()).toContain(name);

    await page.getByRole("button", { name: `Delete ${name}` }).click();
    await expect(page.getByText("Trip deleted.")).toBeVisible();
    await expect(page.getByText(name)).toHaveCount(0);
  });
});

test("My trips asks you to sign in", async ({ page }) => {
  await page.goto("/commutes");
  await expect(page).toHaveURL(/signin/);
});
