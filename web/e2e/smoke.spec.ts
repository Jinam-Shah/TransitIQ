import { expect, test } from "@playwright/test";

test("home page and navigation", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Where are you going?" })).toBeVisible();
  await expect(page.getByText("Transit data:")).toBeVisible(); // MBTA credit on every page
});

for (const [path, heading] of [
  ["/lines", "Lines"],
  ["/buses", "Buses"],
  ["/map", "Live map"],
  ["/accessibility", "Elevators and escalators"],
  ["/ask", "Ask TransitIQ"],
] as const) {
  test(`${path} loads`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test("a station shows its departure board", async ({ page }) => {
  await page.goto("/stations/place-pktrm");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Park Street");
  await expect(page.getByRole("heading", { name: "Departures" })).toBeVisible();
});

test("a bus route page", async ({ page }) => {
  await page.goto("/buses/39");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("39");
});
