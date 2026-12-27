import { expect, test } from "@playwright/test";

test("pages carry the security headers", async ({ request }) => {
  const res = await request.get("/");
  const h = res.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-powered-by"]).toBeUndefined();
});

test("other sites cannot post to our API routes", async ({ request }) => {
  const res = await request.post("/api/ask", {
    data: { question: "Which line is most on time?" },
    headers: { origin: "https://evil.example" },
  });
  expect(res.status()).toBe(403);
});

test("the private data routes need a signed-in rider", async ({ request }) => {
  expect((await request.get("/api/commutes/export", { maxRedirects: 0 })).status()).toBeGreaterThanOrEqual(300);
  expect((await request.post("/api/push", { data: {} })).status()).toBe(401);
});
