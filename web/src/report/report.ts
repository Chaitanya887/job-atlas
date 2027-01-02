/** Turns a scan into the sentences of the daily report. No screen code, so every rule can be tested. */
import { countryName, REMOTE_CODE } from "../../../shared/countries.ts";
import { sourceName } from "../../../shared/sources.ts";
import { hiringIn, live, total, type ScanCounts, type ScanEntry } from "../../../shared/scans.ts";
import { byCountry, problems, resultOf, siteState, type Problem } from "../dashboard/model.ts";

const n = (x: number) => x.toLocaleString("en"), signed = (x: number) => (x > 0 ? `+${n(x)}` : x < 0 ? `−${n(-x)}` : "0");
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
/** For numbers that are only a rough guide. */
const about = (x: number) => n(x >= 1000 ? Math.round(x / 100) * 100 : x >= 100 ? Math.round(x / 10) * 10 : x);
const earlier = (scans: ScanEntry[], s: ScanEntry) => scans.filter((x) => x.at < s.at && x.id !== s.id);

export type Tone = "good" | "look" | "bad";
export function headline(s: ScanEntry, late: boolean): { tone: Tone; text: string } {
  if (late) return { tone: "bad", text: "The daily scan is overdue" };
  return { ok: { tone: "good" as const, text: "The scan went well" }, look: { tone: "look" as const, text: "The scan worked, but something needs a look" }, site: { tone: "bad" as const, text: "The new jobs were saved, but the website wasn't updated" }, none: { tone: "bad" as const, text: "The scan failed, so nothing new was published" } }[resultOf(s)];
}

/* ---------- do you need to do anything? ---------- */
/** A problem flagged this many scans in a row probably won't clear by itself. */
const STUCK = 3;
export interface Todo { answer: "No" | "Not yet" | "Yes"; text: string; /** a page on GitHub that helps */ open?: "scan" | "site" }
export function todo(scans: ScanEntry[], s: ScanEntry, late: boolean): Todo {
  if (late) return { answer: "Yes", text: "No scan has reported for more than a day. Start one by hand. If that works, check the timer that starts it each morning.", open: "scan" };
  const result = resultOf(s), flagged = problems(scans, s, sourceName).filter((p) => p.level === 0), worst = flagged.reduce<Problem | undefined>((a, p) => (!a || p.n > a.n ? p : a), undefined);
  if (result === "site") return { answer: "Yes", text: "Start “Publish site” by hand, which puts the saved jobs on the website in a few minutes.", open: "site" };
  if (result === "none") return { answer: "Yes", text: worst && worst.n >= 2 ? `This is failure number ${worst.n} in a row, so it needs a fix. The reason is under Problems.` : "Read the reason under Problems, then start another scan by hand. If that fails too, it needs a fix.", open: "scan" };
  if (!worst) return { answer: "No", text: "Everything that matters worked." };
  return worst.n >= STUCK ? { answer: "Yes", text: `One problem has been there for ${worst.n} scans in a row, so it probably needs a fix: ${worst.text.replace(/\.$/, "")}.` }
    : { answer: "Not yet", text: "Look again tomorrow. Most problems like this clear by themselves. If it's still there on the third day, this will say so." };
}

/* ---------- the numbers ---------- */
export interface Number { label: string; value?: number; change?: number }
export function numbers(scans: ScanEntry[], s: ScanEntry): Number[] {
  const before = earlier(scans, s).filter(live).at(-1), old = s.jobsBefore ?? before?.jobsAfter;
  return [
    { label: "Jobs on the site", value: s.jobsAfter, change: old === undefined ? undefined : s.jobsAfter - old },
    { label: "Added", value: s.added }, { label: "Removed", value: s.removed },
    { label: "Companies", value: s.companies || undefined, change: s.companies && before?.companies ? s.companies - before.companies : undefined },
  ];
}

/* ---------- what changed ---------- */
const UNUSUAL = 0.4, USUAL_FROM = 7, MOVED = { jobs: 20, share: 0.02, each: 3 };
/** What a place's line says after its number: who added most there. */
const hirers = (counts: ScanCounts | undefined, cc: string) => { const top = counts?.changes ? hiringIn(counts, new Set([cc]), 3) : []; return top.length ? ` Most new jobs: ${top.map((c) => `${c.name} ${n(c.jobs)}`).join(", ")}.` : ""; };

export function changed(scans: ScanEntry[], s: ScanEntry, counts?: ScanCounts): string[] {
  const out: string[] = [], past = earlier(scans, s).filter(live), usual = past.map((x) => x.added).filter((x) => x !== undefined).slice(-USUAL_FROM);
  if (s.added !== undefined && usual.length >= 3) {
    const mid = median(usual), broken = !s.sources || !!s.missing?.length || s.sources.some((x) => siteState(s, x.source) === "fail");
    if (s.added < mid * (1 - UNUSUAL)) out.push(`Fewer new jobs than usual: ${n(s.added)}, usually about ${about(mid)}.${broken ? "" : " No site failed, so it was probably a quiet day for hiring."}`);
    else if (s.added > mid * (1 + UNUSUAL)) {
      const top = [...(s.sources ?? [])].filter((x) => x.added).sort((a, b) => b.added! - a.added!)[0];
      out.push(`More new jobs than usual: ${n(s.added)}, usually about ${about(mid)}.${top ? ` ${sourceName(top.source)} added the most (${n(top.added!)}).` : ""}`);
    }
  }
  const before = past.filter((x) => x.places).at(-1);
  if (s.places && before?.places) {
    const moves = byCountry({ ...before.places, ...s.places }).map((cc) => { const only = new Set([cc]), now = total(s.places!, only)[0], was = total(before.places!, only)[0]; return { cc, now, was, by: now - was }; })
      .filter((m) => Math.abs(m.by) >= MOVED.jobs && Math.abs(m.by) >= m.was * MOVED.share).sort((a, b) => Math.abs(b.by) - Math.abs(a.by));
    for (const m of [...moves.filter((m) => m.by > 0).slice(0, MOVED.each), ...moves.filter((m) => m.by < 0).slice(0, MOVED.each)])
      out.push(`${countryName(m.cc)} ${m.was ? `${signed(m.by)}, to ${n(m.now)}` : `is new, with ${n(m.now)} jobs`}.${m.by > 0 ? hirers(counts, m.cc) : ""}`);
    if (!moves.length) out.push("No country changed much.");
  }
  return out;
}

/** Every country, also the ones that stayed the same, so nothing seems to be missing. Jobs that name no country are their own line. */
export interface CountryRow { cc: string; name: string; jobs: number; added?: number; removed?: number }
export function countries(scans: ScanEntry[], s: ScanEntry): { rows: CountryRow[]; all: number; moved?: number } {
  const before = earlier(scans, s).filter((x) => live(x) && x.places).at(-1);
  const rows = byCountry({ ...before?.places, ...s.places }).map((cc): CountryRow => { const [jobs, added, removed] = total(s.places ?? {}, new Set([cc])); return { cc, name: countryName(cc), jobs, ...(s.changes && { added, removed }) }; });
  const real = rows.filter((r) => r.cc !== REMOTE_CODE);
  return { rows, all: real.length, ...(s.changes && { moved: real.filter((r) => r.added || r.removed).length }) };
}

/* ---------- still catching up ---------- */
/** Scans looked back to work out how fast a backlog shrinks. */
const PACE = 3;
export function waiting(scans: ScanEntry[], s: ScanEntry): string[] {
  const rows = (x: ScanEntry) => new Map((x.sources ?? []).map((y) => [y.source, y.missed]));
  // A full scan makes every page due, so its backlog can't be compared.
  const past = earlier(scans, s).filter((x) => x.sources?.length && !x.full).map(rows), out: string[] = [];
  for (const [source, now] of rows(s)) {
    const row = past.map((x) => x.get(source)).filter((x) => x !== undefined).slice(-PACE), was = row.at(-1), name = sourceName(source);
    if (!now) { if (was && !s.full) out.push(`${name}: done. The ${n(was)} pages that were waiting have been read.`); continue; }
    const start = `${name}: ${n(now)} ${now === 1 ? "page" : "pages"} waiting`;
    if (!was || s.full) { out.push(`${start}. They stay in line for the next scans.`); continue; }
    const pace = (row[0]! - now) / row.length, days = Math.ceil(now / pace);
    out.push(now < was ? `${start}, down from ${n(was)}.${pace > 0 ? ` ${days > 30 ? "More than a month" : `About ${days} more ${days === 1 ? "day" : "days"}`} at this pace.` : ""}`
      : `${start}, ${now === was ? "the same as last time" : `up from ${n(was)}`}. It isn't shrinking at the moment.`);
  }
  return out;
}

/* ---------- when is the next one? ---------- */
/** Scans start at 00:30 UTC. Says when the next report is due, and whether that moment has passed. */
export function nextReport(scans: ScanEntry[], s: ScanEntry, now = Date.now()): { at: Date; state: "later" | "running" | "slow" } {
  const today = new Date(now); today.setUTCHours(0, 30, 0, 0);
  const took = scans.filter((x) => x.start && live(x) && !x.full).slice(-7).map((x) => +new Date(x.at) - +new Date(x.start!)), long = took.length ? median(took) : 65 * 6e4;
  const pending = now >= +today && +new Date(s.at) < +today, at = new Date(+today + long + (now >= +today && !pending ? 864e5 : 0));
  return { at, state: !pending ? "later" : now > +at + 20 * 6e4 ? "slow" : "running" };
}
