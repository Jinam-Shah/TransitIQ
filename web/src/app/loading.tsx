import { Loader2 } from "lucide-react";

/** Shown the moment you tap a tab, until the page arrives (the free API host can be slow). */
export default function Loading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite">
      <div className="flex items-center gap-3">
        <div className="h-9 w-48 animate-pulse rounded-lg bg-slate-200" />
        <Loader2 size={20} className="animate-spin text-brand-600" aria-hidden />
        <span className="sr-only">Loading…</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card h-36 animate-pulse bg-slate-100" />
        ))}
      </div>
    </div>
  );
}
