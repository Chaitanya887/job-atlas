/** What the dashboard shows, worked out from the list of scans. No screen code, so it can be tested on its own. */
import { live, total, type Count, type ScanEntry, type ScanSource } from "../../../shared/scans.ts";

const DAY = 864e5;
export const dayOf = (s: { at: string }) => s.at.slice(0, 10);
const shift = (day: string, by: number) => new Date(+new Date(day) + by * DAY).toISOString().slice(0, 10);

/** Drops the parts of a scan the page can't use, so one damaged entry can't spoil the charts of all the others. */
export const usable = (scans: ScanEntry[]): ScanEntry[] => scans.filter((s) => !!s?.id && !Number.isNaN(Date.parse(s.at))).map((s) => {
  const out = { ...s };
  for (const k of ["sources", "missing", "reasons", "notes", "prepare", "checks", "lost"] as const) if (out[k] !== undefined && !Array.isArray(out[k])) delete out[k];
  if (out.sources) out.sources = out.sources.filter((x) => !!x?.source && Array.isArray(x.errors));
  for (const k of ["places", "pages"] as const) if (typeof out[k] !== "object" || !out[k]) delete out[k];
  return out;
});

/* ---------- jobs per day ---------- */
export interface Day { day: string; total?: number; added?: number; removed?: number; /** a scan that day didn't record its changes, so the real numbers are higher */ partial?: boolean }
const changesOf = (s: ScanEntry, picked: Set<string>): { added: number; removed: number } | undefined => {
  if (!picked.size && s.added !== undefined && s.removed !== undefined) return { added: s.added, removed: s.removed };
  if (!s.places || !s.changes) return undefined;
  const [, added, removed] = total(s.places, picked);
  return { added, removed };
};
export const jobsOf = (s: ScanEntry, picked: Set<string>) => (!picked.size ? s.jobsAfter : s.places && total(s.places, picked)[0]);
export { changesOf };
/** One entry per calendar day up to the chosen scan, also for days without a scan, so gaps stay visible. */
export function daily(scans: ScanEntry[], until: ScanEntry, range: number, picked: Set<string>): Day[] {
  const last = dayOf(until), past = scans.filter((s) => s.at <= until.at && live(s)), first = past[0] ? dayOf(past[0]) : last;
  const byDay = Map.groupBy(past, dayOf), out: Day[] = [];
  for (let i = range - 1; i >= 0; i--) {
    const day = shift(last, -i);
    if (day < first) continue;
    const list = byDay.get(day) ?? [], known = list.map((s) => changesOf(s, picked)).filter((x) => x !== undefined);
    // The last scan of a day has its total. An earlier one stands in when the last has no numbers for this place.
    const d: Day = { day, total: list.map((s) => jobsOf(s, picked)).filter((x) => x !== undefined).at(-1) };
    if (known.length) { d.added = known.reduce((n, x) => n + x.added, 0); d.removed = known.reduce((n, x) => n + x.removed, 0); if (known.length < list.length) d.partial = true; }
    out.push(d);
  }
  return out;
}
/** Last known value minus the first known one. */
export function rise(days: Day[]): number | undefined {
  const t = days.map((d) => d.total).filter((x) => x !== undefined);
  return t.length > 1 ? t.at(-1)! - t[0]! : undefined;
}
export const inRange = (scans: ScanEntry[], until: ScanEntry, range: number) => { const from = shift(dayOf(until), 1 - range); return scans.filter((s) => s.at <= until.at && dayOf(s) >= from); };
export const byCountry = (places: Record<string, Count>) => [...new Set(Object.keys(places).flatMap((k) => k.split("+")))];

/* ---------- how a scan went ---------- */
export type Result = "ok" | "look" | "site" | "none";
export const resultOf = (s: ScanEntry): Result => (s.published ? (s.reasons?.length || s.checks?.length || s.lost?.length ? "look" : "ok") : s.saved ? "site" : "none");
export const RESULT: Record<Result, string> = { ok: "OK", look: "Needs a look", site: "Published late", none: "Not published" };
export const minutesOf = (s: ScanEntry) => (s.start ? Math.round((+new Date(s.at) - +new Date(s.start)) / 6e4) : undefined);
export const duration = (m?: number) => (m === undefined ? "–" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);
/** Scans start at 00:30 UTC. */
export const nextScan = (now = Date.now()) => { const d = new Date(now); d.setUTCHours(0, 30, 0, 0); return +d > now ? d : new Date(+d + DAY); };

export type Cause = "gone" | "slow" | "refused" | "fault" | "format" | "timeout" | "connect" | "other";
export const CAUSE: Record<Cause, { label: string; help: string }> = {
  gone: { label: "Page is gone", help: "The company closed its page, made it private or moved. After three failures in a row it is tried only about once a month." },
  slow: { label: "Asked us to slow down", help: "The site limits how fast we may read. These pages are tried again in later scans." },
  refused: { label: "Refused us", help: "The site doesn't allow automated visits. There is nothing to fix on our side." },
  fault: { label: "Fault at the site", help: "The site itself had a problem. It normally clears by the next scan." },
  format: { label: "Answer not understood", help: "The site sent something other than a job list. If a whole site shows this, its reader needs an update." },
  timeout: { label: "Too slow to answer", help: "It normally clears by the next scan." },
  connect: { label: "Couldn't connect", help: "It normally clears by the next scan." },
  other: { label: "Something else", help: "Open the site's row for the exact message." },
};
export function causeOf(error: string): Cause {
  const http = Number(/HTTP (\d{3})/.exec(error)?.[1]);
  return http === 404 || http === 410 || /account is closed/i.test(error) ? "gone" : http === 429 ? "slow" : http === 401 || http === 403 ? "refused" : http >= 500 ? "fault"
    : /new format/i.test(error) ? "format" : /too long/i.test(error) ? "timeout" : /connect/i.test(error) ? "connect" : "other";
}
export function causes(s: ScanEntry): Partial<Record<Cause, number>> {
  const out: Partial<Record<Cause, number>> = {};
  for (const e of s.sources?.flatMap((x) => x.errors) ?? []) { const c = causeOf(e.error); out[c] = (out[c] ?? 0) + e.count; }
  return out;
}

export type State = "ok" | "part" | "fail" | "none";
export const STATE: Record<State, { label: string; sign: string; tone: string }> = {
  ok: { label: "Worked", sign: "✓", tone: "bg-yes-soft text-yes" }, part: { label: "Partly failed", sign: "!", tone: "bg-maybe-soft text-maybe" },
  fail: { label: "Failed", sign: "✕", tone: "bg-no-soft text-no" }, none: { label: "Not run", sign: "–", tone: "bg-soft text-muted" },
};
/** Everything a scan set out to read, in pages. A site that is read as one list counts as one page. */
export function pagesOf(s: ScanEntry) {
  const add = (f: (x: ScanSource) => number) => (s.sources ?? []).reduce((n, x) => n + f(x), 0);
  return { due: add((x) => x.due), loaded: add((x) => x.read - x.failed), failed: add((x) => x.failed), gone: causes(s).gone ?? 0, missed: add((x) => x.missed), sites: (s.sources?.length ?? 0) + (s.missing?.length ?? 0), failedSites: (s.sources ?? []).filter((x) => stateOf(x) === "fail").length + (s.missing?.length ?? 0) };
}
/** Pages that are gone are normal, so they alone don't make a site look broken. */
export function stateOf(s?: ScanSource): State {
  if (!s) return "none";
  if (!s.finished || (s.read > 0 && s.failed >= s.read)) return "fail";
  const real = s.errors.reduce((n, e) => (causeOf(e.error) === "gone" ? n : n + e.count), 0);
  return s.missed > 0 || (real > 0 && real >= s.read / 100) ? "part" : "ok";
}
export const siteState = (s: ScanEntry, source: string): State => (s.missing?.includes(source) ? "fail" : stateOf(s.sources?.find((x) => x.source === source)));
/** The worst of a day's scans, so a bad one isn't hidden by a good one. */
export function dayState(list: ScanEntry[], source: string): State {
  const all = list.map((s) => siteState(s, source));
  return (["fail", "part", "ok"] as const).find((x) => all.includes(x)) ?? "none";
}
/** How many scans in a row, up to and including this one, pass the test. */
export function streak(scans: ScanEntry[], until: ScanEntry, test: (s: ScanEntry) => boolean) {
  const past = scans.filter((s) => s.at <= until.at); let n = 0;
  while (n < past.length && test(past[past.length - 1 - n]!)) n++;
  return { n, since: n ? dayOf(past[past.length - n]!) : undefined };
}

export interface Problem { level: 0 | 1 | 2; site?: string; text: string; help?: string; n: number; since?: string }
/** Worst first: what the scan itself flagged, then sites that failed, then partly, then things that are only worth knowing. */
export function problems(scans: ScanEntry[], s: ScanEntry, name: (source: string) => string): Problem[] {
  const out: Problem[] = [], told = new Set<string>();
  for (const r of s.reasons ?? []) {
    // This list comes with the website, so whoever reads it has the website that was published after all.
    if (r.key === "stopped" && s.saved) { out.push({ level: 2, text: "The first try to publish failed. It was done again by itself, and the website now has this scan's jobs.", help: `Cause: ${r.text.replace(/^.*?wasn't updated: /, "")}`, ...streak(scans, s, (x) => !!x.saved && !x.published) }); continue; }
    const site = /^\w+:(\w+)$/.exec(r.key)?.[1]; if (site) told.add(site);
    out.push({ level: 0, site, text: r.text, ...streak(scans, s, (x) => !!x.reasons?.some((y) => y.key === r.key)) });
  }
  for (const l of s.lost ?? []) out.push({ level: 0, text: l === "counts" ? "This scan's details couldn't be saved, so the parts by country, company and age are missing." : "The list of new jobs worth a look couldn't be made.", help: "The jobs on the site are fine.", ...streak(scans, s, (x) => !!x.lost?.includes(l)) });
  for (const c of s.checks ?? []) out.push({ level: 0, text: `The numbers don't add up. ${c}`, help: "The jobs on the site are fine, but don't rely on this scan's counts.", ...streak(scans, s, (x) => !!x.checks?.length) });
  for (const x of s.sources ?? []) {
    const state = stateOf(x);
    if (told.has(x.source) || state === "ok" || state === "none") continue;
    const real = x.errors.filter((e) => causeOf(e.error) !== "gone" || state === "fail").sort((a, b) => b.count - a.count)[0], row = streak(scans, s, (y) => siteState(y, x.source) === state);
    const bits = [real && `${CAUSE[causeOf(real.error)].label.toLowerCase()} on ${real.count.toLocaleString("en")} of ${x.read.toLocaleString("en")} ${x.read === 1 ? "page" : "pages"}`, x.missed && `ran out of time with ${x.missed.toLocaleString("en")} pages unread`, !x.finished && "stopped early"].filter(Boolean).join(", and ");
    out.push({ level: state === "fail" ? 1 : 2, site: x.source, text: `${name(x.source)}: ${bits}.`, help: x.missed ? "Normal while there are many new pages. Pages with jobs are read first, and the rest stay in line." : real && (row.n >= 5 && causeOf(real.error) === "slow" ? "This keeps happening, so it probably won't clear by itself." : CAUSE[causeOf(real.error)].help), ...row });
  }
  for (const p of s.prepare ?? []) if (!p.ok && !s.reasons?.some((r) => r.key === `step:${p.name}`)) out.push({ level: 2, text: `${p.name} couldn't be refreshed${p.result ? `, ${p.result}` : ""}.`, help: /HTTP 40[13]/.test(p.error ?? "") ? CAUSE.refused.help : "It is tried again in the next scan.", ...streak(scans, s, (x) => !!x.prepare?.some((y) => y.name === p.name && !y.ok)) });
  return out.sort((a, b) => a.level - b.level);
}

/* ---------- axes ---------- */
/** Round numbers that cover the range, three to six of them. */
export function ticks(lo: number, hi: number): number[] {
  if (!(hi > lo)) { const pad = Math.max(1, Math.abs(lo) * 0.01); lo -= pad; hi += pad; }
  const raw = (hi - lo) / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = Math.max(1, [1, 2, 2.5, 5, 10].map((m) => m * mag).find((m) => m >= raw && Number.isInteger(m)) ?? 10 * mag);
  const out: number[] = [];
  for (let t = Math.floor(lo / step) * step; t < hi + step; t += step) out.push(t);
  return out;
}
