import { describe, expect, it } from "vitest";
import { sameOrigin } from "./origin";

const req = (headers: Record<string, string>) => new Request("https://app.example/api/ask", { method: "POST", headers });

describe("sameOrigin", () => {
  it("accepts our own pages and requests without an Origin", () => {
    expect(sameOrigin(req({ origin: "https://app.example", host: "app.example" }))).toBe(true);
    expect(sameOrigin(req({ host: "app.example" }))).toBe(true);
    expect(sameOrigin(req({ origin: "https://app.example", "x-forwarded-host": "app.example", host: "internal:3000" }))).toBe(true);
  });
  it("refuses other sites and junk", () => {
    expect(sameOrigin(req({ origin: "https://evil.example", host: "app.example" }))).toBe(false);
    expect(sameOrigin(req({ origin: "null", host: "app.example" }))).toBe(false);
  });
});
