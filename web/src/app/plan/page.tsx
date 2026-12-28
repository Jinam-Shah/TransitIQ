import Link from "next/link";
import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { PendingLink } from "@/components/Pending";
import { JourneyResults } from "@/components/JourneyResults";
import { LivePredictions } from "@/components/LivePredictions";
import { PlanForm } from "@/components/PlanForm";
import { SweetSpotChart } from "@/components/SweetSpotChart";
import { api, ApiError } from "@/lib/api";
import { nextDays } from "@/lib/format";
import { bestTimeWindow, journeysQuery, planValues, type Search } from "@/lib/plan";
import type { AccessAlert, JourneysResponse, Place, SweetSpot } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Plan a trip" };
// on the free API host (0.1 CPU) an "arrive by" search can take ~10 s (D-041)
export const maxDuration = 60;

async function lookup(id?: string): Promise<Place | null> {
  if (!id) return null;
  return api<Place>("v1/places/lookup", { id }, 3600).catch(() => null);
}

export default async function PlanPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const v = planValues(sp);
  const [from, to] = await Promise.all([lookup(v.from), lookup(v.to)]);
  // the form always sends both; a link with only one ("Plan from here") just fills it in
  const submitted = ("from" in sp && "to" in sp) || ("origin" in sp && "destination" in sp);
  const searchKey = new URLSearchParams(sp as Record<string, string>).toString();
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold tracking-tight">Plan a trip</h1>
      <div className="card">
        <PlanForm values={v} from={from} to={to} days={nextDays(7)} searchKey={searchKey} />
      </div>
      {submitted && (
        // the form shows at once; the search (seconds on the free API host) streams in below
        <Suspense key={searchKey} fallback={<Searching arrive={v.mode === "arrive"} />}>
          <Results sp={sp} v={v} />
        </Suspense>
      )}
      {!submitted && (
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            ["place-lngmd", "place-alfcl", "Longwood Medical Area → Alewife"],
            ["place-harsq", "place-kencl", "Harvard → Kenmore"],
            ["place-sstat", "place-aport", "South Station → Airport"],
          ].map(([f, t, label]) => (
            <Link key={label} className="card card-hover no-underline" href={`/plan?${new URLSearchParams({ from: f, to: t, mode: "now" })}`}>
              <p className="eyebrow">Try</p>
              <p className="font-semibold text-slate-900">{label}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function Searching({ arrive }: { arrive: boolean }) {
  return (
    <div className="space-y-4" role="status" aria-live="polite">
      <div className="card flex items-center gap-3 text-sm text-slate-700">
        <Loader2 size={18} className="shrink-0 animate-spin text-brand-600" />
        <span>
          Finding the best routes…{" "}
          <span className="text-slate-500">{arrive ? "\"Arrive by\" searches can take 10-15 seconds on our free server." : "This takes a few seconds."}</span>
        </span>
      </div>
      {[0, 1].map((i) => (
        <div key={i} className="card h-40 animate-pulse bg-slate-100" />
      ))}
    </div>
  );
}

async function Results({ sp, v }: { sp: Search; v: ReturnType<typeof planValues> }) {
  const bestOnRequest = process.env.TRANSITIQ_BEST_TIME === "on-request";
  let data: JourneysResponse | null = null;
  let access: AccessAlert[] = [];
  let problem: string | null = null;
  if (!v.from || !v.to) problem = "Pick a station or stop from the suggestions for both From and To.";
  else if (v.from === v.to) problem = "From and To are the same place.";
  else {
    try {
      data = await api<JourneysResponse>("v1/journeys", journeysQuery(v), 30);
      if (!data.options.length) problem = "No MBTA trip between these at that time. Try another time.";
      const ids = [
        ...new Set(data.options.flatMap((o) => o.legs.flatMap((l) => (l.kind === "ride" ? [l.from.station_id, l.to.station_id] : [])))),
      ].filter(Boolean) as string[];
      access = await api<{ data: AccessAlert[] }>("v1/live/accessibility", { station: ids.slice(0, 20) }, 120)
        .then((r) => r.data)
        .catch(() => []);
    } catch (e) {
      problem =
        e instanceof ApiError && e.status === 503 ? "The MBTA timetable is still loading. Try again in a minute." : e instanceof Error ? e.message : String(e);
    }
  }
  if (problem) return <div className="card border-amber-300 bg-amber-50 text-sm text-amber-950">{problem}</div>;
  if (!data) return null;
  const found = data;
  const saveHrefs = found.options.map((o) =>
    `/commutes?${new URLSearchParams({
      origin: found.from.id,
      destination: found.to.id,
      arrive: v.mode === "arrive" ? v.time : o.arrive.slice(11, 16),
      walk_to: v.walk_to,
      walk_from: v.walk_from,
      confidence: v.confidence,
    })}#add`,
  );
  return (
    <>
      <JourneyResults data={found} live={v.mode === "now"} access={access} saveHrefs={saveHrefs} />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="mb-3 font-semibold">Departures from {found.from.name}</h2>
          <LivePredictions stop={found.from.id} compact />
        </section>
        {v.mode === "arrive" && bestOnRequest && sp.best !== "1" && (
          <section className="card flex flex-col items-start justify-center gap-2">
            <h2 className="font-semibold">When is it best to go?</h2>
            <p className="text-sm text-slate-600">
              Compare leaving earlier or later around {v.time}. This search takes up to a minute on our free server.
            </p>
            <PendingLink className="btn" pendingLabel="Working it out… (up to a minute)" href={`/plan?${new URLSearchParams({ ...(sp as Record<string, string>), best: "1" })}`}>
              Show the best times
            </PendingLink>
          </section>
        )}
        {v.mode === "arrive" && (!bestOnRequest || sp.best === "1") && (
          <Suspense
            fallback={
              <div className="card flex h-64 items-center justify-center gap-2 text-sm text-slate-600" role="status">
                <Loader2 size={18} className="animate-spin text-brand-600" /> Working out the best time to go…
              </div>
            }
          >
            <BestTime from={found.from.id} to={found.to.id} day={v.day} time={v.time} walkTo={v.walk_to} walkFrom={v.walk_from} confidence={v.confidence} />
          </Suspense>
        )}
      </div>
      <p className="text-xs text-slate-500">
        Times from the MBTA schedule; live departures for your first ride when leaving now. Subway delays from a year of real trips.
      </p>
    </>
  );
}

/** Streams in after the trip: a few seconds of searching, which the trip itself does not wait for. */
async function BestTime(props: { from: string; to: string; day: string; time: string; walkTo: string; walkFrom: string; confidence: string }) {
  const w = bestTimeWindow(props.time);
  try {
    const data = await api<SweetSpot>(
      "v1/journeys/best-time",
      {
        from: props.from,
        to: props.to,
        day: props.day,
        ...w,
        walk_to_minutes: props.walkTo,
        walk_from_minutes: props.walkFrom,
        confidence: props.confidence,
      },
      600,
    );
    return <SweetSpotChart data={data} chosen={`${props.day}T${props.time}`} />;
  } catch {
    return null;
  }
}
