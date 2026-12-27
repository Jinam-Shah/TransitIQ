import { expect, test } from "@playwright/test";

test("the Ask page is either ready or says why not", async ({ page }) => {
  await page.goto("/ask");
  const ready = page.getByLabel("Your question");
  const off = page.getByText("Ask TransitIQ is switched off");
  await expect(ready.or(off)).toBeVisible();
});

test("asking a question shows an answer, the rows and the SQL", async ({ page }) => {
  test.skip(process.env.E2E_ASK !== "1", "set E2E_ASK=1 to spend one Gemini question");
  await page.goto("/ask");
  await page.getByLabel("Your question").fill("How many bus routes does the MBTA run?");
  await page.keyboard.press("Enter");
  const answer = page.locator("article").first();
  await expect(answer).toBeVisible();
  await expect(answer.locator("table")).toBeVisible();
  await answer.getByText("The query behind this answer").click();
  await expect(answer.locator("pre")).toContainText("gold.dim_route");
});

test("out-of-scope questions are refused without data", async ({ page }) => {
  test.skip(process.env.E2E_ASK !== "1", "set E2E_ASK=1 to spend one Gemini question");
  await page.goto("/ask");
  await page.getByLabel("Your question").fill("When is the next train at Harvard?");
  await page.keyboard.press("Enter");
  await expect(page.locator("article").first()).toBeVisible();
  await expect(page.locator("article").first().locator("table")).toHaveCount(0);
});
