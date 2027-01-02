/** Turns a scan into the sentences of the daily report. No screen code, so every rule can be tested. */
import { countryName, REMOTE_CODE } from "../../../shared/countries.ts";
import { sourceName } from "../../../shared/sources.ts";
import { hiringIn, live, split, total, type Ages, type Dim, type ScanCounts, type ScanEntry } from "../../../shared/scans.ts";
import { byCountry, pagesOf, problems, resultOf, type Problem } from "../dashboard/model.ts";

const n = (x: number) => x.toLocaleString("en");
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
/** For numbers that are only a rough guide. */
const about = (x: number) => n(x >= 1000 ? Math.round(x / 100) * 100 : x >= 100 ? Math.round(x / 10) * 10 : x);
const earlier = (scans: ScanEntry[], s: ScanEntry) => scans.filter((x) => x.at < s.at && x.id !== s.id);

export type Tone = "good" | "look" | "bad";
export function headline(s: ScanEntry, late: boolean): { tone: Tone; text: string } {
  if (late) return { tone: "bad", text: "The daily scan is overdue" };
  const result = resultOf(s), flagged = (s.reasons ?? []).some((r) => r.key !== "stopped") || !!s.checks?.length || !!s.lost?.length;
  return { ok: { tone: "good" as const, text: "The scan went well" }, look: { tone: "look" as const, text: "The scan worked, but something needs a look" }, site: { tone: "good" as const, text: "The scan went well, but was published a little late" }, none: { tone: "bad" as const, text: "The scan failed, so nothing new was published" } }[result === "site" && flagged ? "look" : result];
}

/* ---------- do you need to do anything? ---------- */
/** A problem flagged this many scans in a row probably won't clear by itself. */
const STUCK = 3;
export interface Todo { answer: "No" | "Not yet" | "Yes"; text: string; /** links to the page on GitHub that starts a scan */ open?: "scan" }
export function todo(scans: ScanEntry[], s: ScanEntry, late: boolean): Todo {
  if (late) return { answer: "Yes", text: "No scan has finished for more than a day, and the backup didn't help either. Start one by hand. If that works, check the timer that starts it each morning.", open: "scan" };
  const result = resultOf(s), flagged = problems(scans, s, sourceName).filter((p) => p.level === 0), worst = flagged.reduce<Problem | undefined>((a, p) => (!a || p.n > a.n ? p : a), undefined);
  // The checker tries a failed scan once more the same day, see scraper/watch.ts.
  if (result === "none" && scans.filter((x) => x.at.slice(0, 10) === s.at.slice(0, 10)).length < 2) return { answer: "Not yet", text: "The scan is tried once more by itself, which takes about an hour and a half. Look again after that." };
  if (result === "none") return { answer: "Yes", text: worst && worst.n >= 2 ? `This is failure number ${worst.n} in a row, so it needs a fix. The reason is under Problems.` : "Read the reason under Problems, then start another scan by hand. If that fails too, it needs a fix.", open: "scan" };
  if (!worst) return { answer: "No", text: "No problem needs your attention." };
  return worst.n >= STUCK ? { answer: "Yes", text: `One problem has been there for ${worst.n} scans in a row, so it probably needs a fix: ${worst.text.replace(/\.$/, "")}.` }
    : { answer: "Not yet", text: "Look again tomorrow. Most problems like this clear by themselves. If it's still there on the third day, this will say so." };
}

/* ---------- the numbers ---------- */
/** The whole scan in two sentences, for someone who has never seen the site. */
export function summary(s: ScanEntry, companies?: number): string {
  const p = pagesOf(s), read = p.sites ? `This scan read ${n(p.loaded)} hiring pages on ${n(p.sites - p.failedSites)} job ${p.sites - p.failedSites === 1 ? "site" : "sites"}. ` : "";
  if (!live(s)) return `${read}Nothing new reached the website, so it still shows the jobs from the scan before.`;
  const now = `the website now lists ${n(s.jobsAfter)} tech jobs${companies ? ` at ${n(companies)} companies` : ""}`;
  return s.added === undefined || s.removed === undefined ? `${read}T${now.slice(1)}.` : `${read}It added ${n(s.added)} jobs and removed ${n(s.removed)}, so ${now}.`;
}

export interface Number { label: string; help: string; value?: number; change?: number }
export function numbers(scans: ScanEntry[], s: ScanEntry, companies?: number, companiesBefore?: number): Number[] {
  const old = s.jobsBefore ?? earlier(scans, s).filter(live).at(-1)?.jobsAfter;
  return [
    { label: "Jobs on the site", help: "Open tech jobs in the countries we cover", value: s.jobsAfter, change: old === undefined ? undefined : s.jobsAfter - old },
    { label: "Added", help: "Weren't on the site before", value: s.added },
    { label: "Removed", help: "Closed, or no longer listed", value: s.removed },
    { label: "Companies hiring", help: "With at least one open job", value: companies, change: companies !== undefined && companiesBefore !== undefined ? companies - companiesBefore : undefined },
  ];
}

const UNUSUAL = 0.4, USUAL_FROM = 7;
/** How the added jobs compare with other days. Nothing is said before there are enough scans to know. */
export function usual(scans: ScanEntry[], s: ScanEntry): string | undefined {
  const past = earlier(scans, s).filter(live).map((x) => x.added).filter((x) => x !== undefined).slice(-USUAL_FROM);
  if (s.added === undefined || past.length < 3) return undefined;
  const mid = median(past), normal = `a typical scan adds about ${about(mid)}`;
  return s.added < mid * (1 - UNUSUAL) ? `Fewer than usual: ${normal}.${s.sources && !pagesOf(s).failedSites ? " No job site failed." : ""}`
    : s.added > mid * (1 + UNUSUAL) ? `More than usual: ${normal}.` : `About as many as usual: ${normal}.`;
}

/* ---------- how new the added jobs are ---------- */
const AGE: [keyof Ages, string][] = [["week", "In the last 7 days"], ["month", "8 to 30 days ago"], ["quarter", "1 to 3 months ago"], ["older", "More than 3 months ago"], ["undated", "No date in the ad"]];
export const ages = (c?: ScanCounts) => (c?.ages ? AGE.map(([key, label]) => ({ key, label, jobs: c.ages![key] ?? 0 })).filter((x) => x.jobs || x.key !== "undated") : undefined);
const some = (c: ScanCounts, dim: Dim, keys: string[]) => { const x = split(c.places, dim, new Set()); return keys.reduce((sum, k) => sum + (x[k]?.[1] ?? 0), 0); };
/** What the added jobs offer. The same groups as on the dashboard. */
export const offers = (c?: ScanCounts) => (c?.changes ? [
  { label: "English is enough", jobs: some(c, "lang", ["english", "plus"]) },
  { label: "A visa is likely", help: "The ad offers one, or the company sponsors now or did before", jobs: some(c, "visa", ["stated", "sponsor", "past"]) },
  { label: "Remote, and open to people in India", jobs: some(c, "remote", ["worldwide", "asia", "india"]) },
] : undefined);

/* ---------- country by country ---------- */
/** Every country, also the ones that stayed the same, so nothing seems to be missing. Jobs that name no country are their own line. */
export interface CountryRow { cc: string; name: string; jobs: number; added?: number; removed?: number; /** who added most there, most first */ top?: string[] }
export function countries(scans: ScanEntry[], s: ScanEntry, counts?: ScanCounts): { rows: CountryRow[]; all: number; moved?: number } {
  const before = earlier(scans, s).filter((x) => live(x) && x.places).at(-1);
  const rows = byCountry({ ...before?.places, ...s.places }).map((cc): CountryRow => { const [jobs, added, removed] = total(s.places ?? {}, new Set([cc])); return { cc, name: countryName(cc), jobs, ...(s.changes && { added, removed }), ...(counts?.changes && added && { top: hiringIn(counts, new Set([cc]), 3).map((c) => `${c.name} (${n(c.jobs)})`) }) }; });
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
    if (!now) { if (was && !s.full) out.push(`${name}: done. No pages are waiting any more.`); continue; }
    const start = `${name}: ${n(now)} ${now === 1 ? "page" : "pages"} still to read`;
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
