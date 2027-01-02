/** Counts what a scan found, and keeps one file per scan. No packages, so the history step can run without installing any. */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DIMS, live, SCAN_FORMAT, type Ages, type Count, type Dim, type NewJob, type ScanCounts, type ScanEntry, type ScanFacts, type ScanFile, type ScanIndex } from "../shared/scans.ts";
import type { Board, Job } from "../shared/types.ts";
import type { RunLog } from "./log.ts";

const source = (j: Job) => j.board.split(":")[0]!;
const OF: Record<Dim, (j: Job) => string | undefined> = { site: source, role: (j) => j.role, level: (j) => j.seniority, visa: (j) => j.visa.s, lang: (j) => j.lang?.s ?? "unknown", remote: (j) => (j.remote ? j.rem?.s ?? "unstated" : undefined) };
/** Without built-in names, because a company can be called "Constructor". */
const blank = <T,>() => Object.create(null) as Record<string, T>;
const combo = (ccs: Iterable<string>) => [...new Set(ccs)].sort().join("+");

export function countJobs(prev: Job[], now: Job[], who: (name: string) => { id: string; name: string }): Omit<ScanCounts, "pages" | "checks"> {
  const had = new Set(prev.map((j) => j.id)), has = new Set(now.map((j) => j.id));
  const places: ScanCounts["places"] = blank(), hiring: ScanCounts["hiring"] = blank();
  const add = (c: Count, i: number) => { while (c.length < i) c.push(0); c[i] = (c[i] ?? 0) + 1; };
  const tally = (jobs: Job[], i: number) => {
    for (const j of jobs) {
      const p = (places[combo(j.places.map((x) => x.cc))] ??= { all: [] });
      add(p.all, i);
      for (const d of DIMS) { const v = OF[d](j); if (v) add(((p[d] ??= {})[v] ??= []), i); }
    }
  };
  const fresh = now.filter((j) => !had.has(j.id));
  tally(now, 0); tally(fresh, 1); tally(prev.filter((j) => !has.has(j.id)), 2);
  for (const j of fresh) {
    if (j.task) continue; // paid online tasks aren't hiring
    const { id, name } = who(j.company), h = (hiring[id] ??= { name, jobs: {} }), k = combo(j.places.map((x) => x.cc));
    h.jobs[k] = (h.jobs[k] ?? 0) + 1;
  }
  const companies = blank<number>();
  for (const js of Map.groupBy(now, (j) => who(j.company).id).values()) { const k = combo(js.flatMap((j) => j.places.map((p) => p.cc))); companies[k] = (companies[k] ?? 0) + 1; }
  return { v: SCAN_FORMAT, changes: true, places, companies, hiring };
}

/**
 * The report must not recommend a job on a misread ad. So its visa quote has to make an offer in plain words, and nothing in it may cast doubt:
 * a refusal, a condition such as staff only or after two years, or the same words about something else. That loses a few good jobs, which are still on the Jobs page.
 */
const V = "(?:visas?|immigration|work(?:ing)? (?:permits?|visas?)|h-?1b|e-3|blue ?card)", OFFERED = new RegExp([
  `\\b${V}\\b[^.;:]{0,45}\\b(?:available|provided|offered|possible|included|supported|considered)\\b`, `\\b(?:we|we're|we'll|will|can|able to|happy to|open to|company|\\w+ (?:sponsors|offers|provides|can|may|will))\\b[^.;]{0,70}\\b(?:sponsor|provid|offer|support|assist|help|cover|arrang|consider)\\w*\\b[^.;]{0,70}\\b${V}\\b`,
  `\\b${V} (?:sponsorship|sponsoring|support|assistance)\\b[^.;:]{0,40}\\b(?:and|&|with|for|if|where)\\b`, `\\b(?:relocation|moving|including|with|full)\\b[^.;:]{0,60}\\b${V} (?:sponsorship|sponsoring|support|assistance)\\b`, `\\b${V} (?:sponsorship|support)\\W{1,4}(?:yes|available|we )`,
  `\\bsponsors (?:\\w+ )?${V}`, `\\bopen to ${V}`, "^TokyoDev says", "^The employer told", "ビザ.{0,6}(?:サポート|スポンサー|支援|取得支援)", "(?:비자|취업비자).{0,10}(?:지원|스폰)", "签证(?:支持|协助|办理)",
].join("|"), "i");
const DOUBT = /\b(?:no|not|nor|none|only|without|unable|cannot|never|unless|unfortunately|existing|already|ineligible|internal|local candidates|limited|clearance|certif\w*|passports?|travel|students?|internships?|tenure|probation|after|whether|currently|within|employees considered|applicants in the US|continuing|must|kein\w*|nicht|geen|niet|sans|pas|ikke|inte)\b|n['’]t\b|NOT|\b(?:legal|current|US|UK|work) (?:work )?authori[sz]ation (?:to work |in |, )|\brequire \w+ work auth|なし|不可|ません/i;
const sure = (v: Job["visa"]) => v.s === "sponsor" || (v.s === "stated" && !!v.e && OFFERED.test(v.e) && !DOUBT.test(v.e));
const PICKS = 10, PER_COMPANY = 2, RECENT_DAYS = 7;
/** New jobs for the daily report: a recent ad in English that offers a visa, or a known sponsor. Few good ones means a short list. */
export function pickJobs(prev: Job[], now: Job[], who: (name: string) => { id: string; name: string }, today: string): NewJob[] {
  const had = new Set(prev.map((j) => j.id)), oldest = new Date(+new Date(today) - RECENT_DAYS * 864e5).toISOString().slice(0, 10);
  const good = now.filter((j) => !had.has(j.id) && !j.task && sure(j.visa) && (j.lang?.s === "english" || j.lang?.s === "plus") && j.posted && j.posted >= oldest && /^https?:\/\//.test(j.url))
    .sort((a, b) => Number(b.visa.s === "stated") - Number(a.visa.s === "stated") || b.posted!.localeCompare(a.posted!) || a.title.localeCompare(b.title));
  const out: NewJob[] = [], perCompany = new Map<string, number>(), seen = new Set<string>();
  for (const j of good) {
    const { id, name } = who(j.company), n = perCompany.get(id) ?? 0, same = `${id} ${j.title.toLowerCase()}`;
    if (n >= PER_COMPANY || seen.has(same)) continue;
    perCompany.set(id, n + 1); seen.add(same);
    out.push({ title: j.title, company: name, places: j.places, visa: j.visa.s, posted: j.posted!, url: j.url, ...(j.visa.e && { proof: j.visa.e.length > 200 ? j.visa.e.slice(0, 199) + "…" : j.visa.e }) });
    if (out.length === PICKS) break;
  }
  return out;
}

export function agesOf(prev: Job[], now: Job[], today: string): Ages {
  const had = new Set(prev.map((j) => j.id)), out: Ages = { week: 0, month: 0, quarter: 0, older: 0, undated: 0 };
  for (const j of now) if (!had.has(j.id)) {
    const days = j.posted ? (+new Date(today) - +new Date(j.posted.slice(0, 10))) / 864e5 : NaN;
    out[Number.isNaN(days) ? "undated" : days <= 7 ? "week" : days <= 30 ? "month" : days <= 90 ? "quarter" : "older"]++;
  }
  return out;
}

/** A page that worked before counts as not loading from the failure that makes it due only monthly, like in run.ts. One that never worked counts at once. */
export function countPages(boards: Board[]): NonNullable<ScanCounts["pages"]> {
  const out: NonNullable<ScanCounts["pages"]> = {};
  for (const b of boards) (out[b.ats] ??= [0, 0, 0, 0])[(b.fails ?? 0) >= (b.relevant ? 10 : b.lastOk ? 3 : 1) ? 2 : b.relevant ? 0 : b.lastOk ? 1 : 3]++;
  return out;
}

/** Compares the counts with the log's own numbers, which are worked out separately. */
export function check(c: Pick<ScanCounts, "places" | "changes" | "ages">, r: Pick<RunLog, "jobsBefore" | "jobsAfter" | "countries" | "sources">): string[] {
  const out: string[] = [], n = (x: number) => x.toLocaleString("en-US"), sum: Count = [0, 0, 0], sites: Record<string, number> = {}, countries: Record<string, number> = {};
  for (const [k, p] of Object.entries(c.places)) {
    p.all.forEach((x, i) => { sum[i] = (sum[i] ?? 0) + (x ?? 0); });
    for (const cc of k.split("+")) countries[cc] = (countries[cc] ?? 0) + (p.all[0] ?? 0);
    for (const [s, x] of Object.entries(p.site ?? {})) sites[s] = (sites[s] ?? 0) + (x[0] ?? 0);
  }
  if (c.changes && r.jobsBefore + sum[1]! - sum[2]! !== r.jobsAfter) out.push(`${n(r.jobsBefore)} jobs before, plus ${n(sum[1]!)} added, minus ${n(sum[2]!)} removed isn't ${n(r.jobsAfter)}.`);
  if (sum[0] !== r.jobsAfter) out.push(`The locations add up to ${n(sum[0]!)} jobs, not ${n(r.jobsAfter)}.`);
  const aged = c.ages && Object.values(c.ages).reduce((a, b) => a + b, 0);
  if (c.changes && aged !== undefined && aged !== sum[1]) out.push(`The added jobs by age add up to ${n(aged)}, not ${n(sum[1]!)}.`);
  const badSites = r.sources.filter((s) => (sites[s.source] ?? 0) !== s.siteAfter).map((s) => s.source);
  if (badSites.length) out.push(`The job counts differ for ${badSites.slice(0, 5).join(", ")}.`);
  const badPlaces = [...new Set([...Object.keys(r.countries), ...Object.keys(countries)])].filter((k) => (r.countries[k] ?? 0) !== (countries[k] ?? 0));
  if (badPlaces.length) out.push(`The job counts differ for these countries: ${badPlaces.slice(0, 5).join(", ")}.`);
  return out;
}

/* ---------- files ---------- */
/** Kept beside the logs, for as long, so the next scan can still save them if saving to main fails. */
const KEEP_DAYS = 14;
const FILE = /^(\d{4}-\d{2}-\d{2})_[\w-]+\.json$/;
export const fileName = (r: { id?: string; at: string }) => `${r.at.slice(0, 10)}_${(r.id ?? r.at.slice(11, 19)).replace(/\W+/g, "-")}.json`;
const put = (p: string, v: unknown) => { writeFileSync(`${p}.tmp`, JSON.stringify(v)); renameSync(`${p}.tmp`, p); };
const list = (dir: string) => (existsSync(dir) ? readdirSync(dir).filter((f) => FILE.test(f)).sort() : []);
/** A damaged file costs one scan's details, never the others. */
function open<T extends { v: number }>(p: string): T | undefined {
  try {
    const x = JSON.parse(readFileSync(p, "utf8")) as T;
    if (!(x?.v >= 1 && x.v <= SCAN_FORMAT)) throw new Error(`unknown format ${x?.v}`);
    return x;
  } catch (e) { if (existsSync(p)) console.warn(`skipped ${p}: ${e}`); return undefined; }
}

export function saveCounts(dir: string, run: { id?: string; at: string }, c: ScanCounts) {
  mkdirSync(dir, { recursive: true });
  put(join(dir, fileName(run)), c);
  const oldest = new Date(+new Date(run.at.slice(0, 10)) - (KEEP_DAYS - 1) * 864e5).toISOString().slice(0, 10);
  for (const f of list(dir)) if (f.slice(0, 10) < oldest) rmSync(join(dir, f));
}

const factsOf = (r: RunLog): ScanFacts => {
  const { countriesBefore: _b, countries: _c, continents: _k, prepare, damaged: _d, boardsAdded: _a, sources, ...rest } = r;
  return { ...rest, id: r.id ?? r.at, ...(prepare && { start: prepare.at, prepare: prepare.steps }), sources: sources.map(({ withJobs: _w, withJobsMissed: _m, ...s }) => ({ ...s, minutes: Math.round(s.minutes * 10) / 10 })) };
};

/** Every known scan by file name: what is already kept, with anything newer from the logs on top. */
export function gather(details: string, runs: RunLog[], counts: string): Map<string, ScanFile> {
  const out = new Map<string, ScanFile>();
  for (const f of list(details)) { const x = open<ScanFile>(join(details, f)); if (x?.facts?.at) out.set(f, x); }
  for (const r of runs) {
    const f = fileName(r), old = out.get(f), kept = live(r) ? open<ScanCounts>(join(counts, f)) : undefined, c = kept ? { ...old?.counts, ...kept } : live(r) ? old?.counts : undefined;
    // Older logs lack what was added and removed. They must not replace a file that has it.
    if (old && !r.continents && live(r)) continue;
    out.set(f, { v: SCAN_FORMAT, facts: factsOf(r), ...(c && { counts: c }) });
  }
  return new Map([...out].sort((a, b) => a[1].facts.at.localeCompare(b[1].facts.at)));
}

/** Writes only what is new or changed, so a finished scan's file stays as it is. */
export function saveDetails(details: string, scans: Map<string, ScanFile>) {
  mkdirSync(details, { recursive: true });
  let written = 0;
  for (const [f, x] of scans) {
    const p = join(details, f);
    if (existsSync(p) && readFileSync(p, "utf8") === JSON.stringify(x)) continue;
    put(p, x); written++;
  }
  return written;
}

/** Scans with all their details on the dashboard. Older ones keep only their line in the list. */
const SHOWN = 90;
export interface Headline { id: string; at: string; published: boolean; jobsAfter: number; added?: number; removed?: number }
/** What the dashboard loads: a list of all scans, and one file for each recent one. */
export function publishScans(out: string, scans: Map<string, ScanFile>, older: Headline[]) {
  const recent = [...scans].slice(-SHOWN), known = new Set(recent.map(([, x]) => x.facts.id));
  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  const entries: ScanEntry[] = older.filter((h) => !known.has(h.id));
  let counted = false, picked = false;
  for (const [f, { facts, counts }] of recent) {
    // Once recorded, always expected. A gap after that is a fault, and the report must say so.
    const lost: ScanEntry["lost"] = !live(facts) ? [] : counts ? (picked && !counts.picks ? ["picks"] : []) : counted ? ["counts"] : [];
    counted ||= !!counts; picked ||= !!counts?.picks;
    if (counts) put(join(out, f), counts);
    entries.push({ ...facts, ...(lost.length && { lost }), ...(counts && { file: f, changes: counts.changes, pages: counts.pages, checks: counts.checks, places: Object.fromEntries(Object.entries(counts.places).map(([k, p]) => [k, p.all])) }) });
  }
  put(join(out, "index.json"), { v: SCAN_FORMAT, scans: entries.sort((a, b) => a.at.localeCompare(b.at)) } satisfies ScanIndex);
  return entries.length;
}
