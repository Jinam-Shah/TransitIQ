import { ShieldCheck } from "lucide-react";
import { PushToggle } from "@/components/PushToggle";
import { SubmitButton } from "@/components/Pending";
import { saveGuardSettings, sendGuardTest } from "@/app/commutes/actions";
import type { GuardSettings } from "@/lib/guard";

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const hourLabel = (h: number) => `${((h + 11) % 12) + 1}:00 ${h < 12 ? "AM" : "PM"}`;

/** Commute Guard settings: this device's notifications, email, quiet hours, a test (D-039). */
export function GuardCard({
  settings,
  vapidKey,
  devices,
  notices,
  message,
  demo = false,
}: {
  settings: GuardSettings;
  vapidKey: string | null;
  devices: number;
  notices: { kind: string; channel: string; status: string; title: string | null; sent_at: string }[];
  message?: string | null;
  demo?: boolean;
}) {
  return (
    <section className="card space-y-4" id="guard">
      <div className="flex items-start gap-3">
        <span className="rounded-xl bg-brand-50 p-2 text-brand-600"><ShieldCheck size={20} /></span>
        <div>
          <h2 className="text-lg font-semibold">Commute Guard</h2>
          <p className="text-sm text-slate-600">
            About an hour before you&rsquo;d leave, we check your trips against MBTA alerts and tell you what to do if one is delayed or
            disrupted.
          </p>
        </div>
      </div>
      {message && <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{message}</p>}
      {demo ? (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          This is the shared demo account, reset every night, so it can&rsquo;t get notifications or email. Sign in with GitHub to
          turn Commute Guard on for your own trips.
        </p>
      ) : (
      <>
      <div className="space-y-2">
        <p className="label">Notifications</p>
        <PushToggle vapidKey={vapidKey} />
        <p className="text-xs text-slate-500">
          {devices === 0 ? "No devices yet." : `${devices} ${devices === 1 ? "device" : "devices"} will be notified.`}
        </p>
      </div>
      <form action={saveGuardSettings} className="space-y-3 border-t border-slate-100 pt-4">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="push_alerts" defaultChecked={settings.push_alerts} /> Push notifications for disruptions
        </label>
        <label className="label">
          Email
          <input className="field" type="email" name="email" placeholder="you@example.com" defaultValue={settings.email ?? ""} maxLength={200} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="email_alerts" defaultChecked={settings.email_alerts} /> Email me disruptions too
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="email_weekly" defaultChecked={settings.email_weekly} /> Weekly email (Sunday evening): my trips and planned closures
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="label">
            Quiet from
            <select className="field" name="quiet_start" defaultValue={settings.quiet_start}>
              {HOURS.map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
          </label>
          <label className="label">
            Until
            <select className="field" name="quiet_end" defaultValue={settings.quiet_end}>
              {HOURS.map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
          </label>
        </div>
        <SubmitButton className="btn w-full" pendingLabel="Saving…">Save Commute Guard settings</SubmitButton>
      </form>
      <form action={sendGuardTest}>
        <SubmitButton className="btn-secondary w-full" pendingLabel="Sending…">Send me a test</SubmitButton>
      </form>
      </>
      )}
      {notices.length > 0 && (
        <div className="border-t border-slate-100 pt-3">
          <p className="eyebrow mb-1">Recent</p>
          <ul className="space-y-1 text-sm">
            {notices.map((n, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span className="truncate">{n.title ?? n.kind}</span>
                <span className="shrink-0 text-xs text-slate-500">
                  {n.channel} · {n.status} · {new Date(n.sent_at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
