/**
 * Small pop-up messages (Phase 12b, D-043). Server Actions redirect with ?toast=<code>;
 * client components call toast("..."). The <Toaster> in the layout shows both.
 */
export type ToastKind = "success" | "info" | "error";

export const TOASTS: Record<string, { text: string; kind: ToastKind }> = {
  "trip-saved": { text: "Trip saved to My trips.", kind: "success" },
  "trip-exists": { text: "That trip is already in My trips.", kind: "info" },
  "trip-deleted": { text: "Trip deleted.", kind: "success" },
  "data-deleted": { text: "All your data was deleted.", kind: "success" },
  "guard-on": { text: "Commute Guard is on for that trip.", kind: "success" },
  "guard-off": { text: "Commute Guard is off for that trip.", kind: "info" },
  "guard-saved": { text: "Commute Guard settings saved.", kind: "success" },
  "test-sent": { text: "Test sent. Check your phone or inbox.", kind: "success" },
};

export const TOAST_EVENT = "tiq-toast";

export function toast(text: string, kind: ToastKind = "success") {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: { text, kind } }));
  }
}

/** /commutes?toast=trip-saved#add -> "/commutes#add": the URL without the toast code. */
export function withoutToast(href: string): string {
  const url = new URL(href, "http://x");
  url.searchParams.delete("toast");
  const q = url.searchParams.toString();
  return `${url.pathname}${q ? `?${q}` : ""}${url.hash}`;
}
