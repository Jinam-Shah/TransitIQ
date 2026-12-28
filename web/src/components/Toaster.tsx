"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Info, TriangleAlert, X } from "lucide-react";
import { TOAST_EVENT, TOASTS, withoutToast, type ToastKind } from "@/lib/toast";

type Item = { id: number; text: string; kind: ToastKind };
const ICON = { success: CheckCircle2, info: Info, error: TriangleAlert };
const STYLE = {
  success: "border-emerald-200 bg-emerald-50 text-emerald-900",
  info: "border-slate-200 bg-white text-slate-800",
  error: "border-amber-300 bg-amber-50 text-amber-950",
};
let next = 1;

/** Shows ?toast=<code> messages from Server Actions and toast() calls; each for 4 seconds. */
export function Toaster() {
  const params = useSearchParams();
  const [items, setItems] = useState<Item[]>([]);

  function add(text: string, kind: ToastKind) {
    const id = next++;
    setItems((list) => [...list.slice(-2), { id, text, kind }]);
    window.setTimeout(() => setItems((list) => list.filter((i) => i.id !== id)), 4000);
  }

  useEffect(() => {
    const code = params.get("toast");
    if (!code) return;
    const t = TOASTS[code];
    if (t) add(t.text, t.kind);
    // forget the code so a reload or Back does not show it again
    window.history.replaceState(window.history.state, "", withoutToast(window.location.href));
  }, [params]);

  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ text: string; kind: ToastKind }>).detail;
      add(d.text, d.kind);
    };
    window.addEventListener(TOAST_EVENT, on);
    return () => window.removeEventListener(TOAST_EVENT, on);
  }, []);

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-24 z-[1400] flex flex-col items-center gap-2 px-4 md:bottom-6"
      role="status"
      aria-live="polite"
    >
      {items.map(({ id, text, kind }) => {
        const Icon = ICON[kind];
        return (
          <div
            key={id}
            className={`pointer-events-auto flex w-full max-w-sm items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium shadow-lg ${STYLE[kind]}`}
          >
            <Icon size={18} className="shrink-0" aria-hidden />
            <span className="flex-1">{text}</span>
            <button
              type="button"
              className="rounded p-0.5 opacity-60 hover:opacity-100"
              aria-label="Dismiss"
              onClick={() => setItems((list) => list.filter((i) => i.id !== id))}
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
