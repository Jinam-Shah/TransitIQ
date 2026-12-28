import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { TOAST_EVENT, TOASTS, toast, withoutToast } from "./toast";

describe("toasts", () => {
  it("removes only the toast code from a URL", () => {
    expect(withoutToast("http://x/commutes?toast=trip-saved")).toBe("/commutes");
    expect(withoutToast("http://x/commutes?saved=guard&toast=guard-saved#guard")).toBe("/commutes?saved=guard#guard");
  });

  it("knows every code the server actions send", () => {
    const actions = readFileSync("src/app/commutes/actions.ts", "utf8");
    const codes = [...actions.matchAll(/toast=([a-z-]+)/g)].map((m) => m[1]);
    const ternaries = [...actions.matchAll(/"([a-z]+-[a-z-]+)"/g)].map((m) => m[1]).filter((c) => c.includes("-"));
    for (const code of [...codes, ...ternaries.filter((c) => c.startsWith("trip-") || c.startsWith("guard-"))]) {
      expect(TOASTS[code], code).toBeDefined();
    }
    expect(codes.length).toBeGreaterThan(3);
  });

  it("toast() announces a message to the Toaster", () => {
    const seen = vi.fn();
    window.addEventListener(TOAST_EVENT, (e) => seen((e as CustomEvent).detail));
    toast("Hello", "info");
    expect(seen).toHaveBeenCalledWith({ text: "Hello", kind: "info" });
  });
});
