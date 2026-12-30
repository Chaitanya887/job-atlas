/** Step 1: refresh sponsor registers and grow the list of boards. A source that fails keeps its previous data. */
import { existsSync, readFileSync } from "node:fs";
import type { Board } from "../shared/types.ts";
import { boardKey } from "../shared/types.ts";
import { ADAPTERS, FEEDS } from "./adapters/index.ts";
import { csvObjects } from "./csv.ts";
import { aggregator, storesignal } from "./sources/seeds.ts";
import { clean, type PrepareReport, type Step } from "./log.ts";
import { findBoards, movedBoards } from "./sources/finder.ts";
import { ca, community, ie, japanDev, nl, uk, us } from "./sources/sponsors.ts";
import { companyId } from "./identity.ts";
import { store, type Curated } from "./store.ts";

const report: PrepareReport = { at: new Date().toISOString(), steps: [], boardsBefore: 0, boardsAfter: 0 };
process.on("uncaughtExceptionMonitor", (e) => store.savePrepareReport({ ...report, fatal: clean(e) }));
/** `kept` says what is used instead when the step fails; `said` describes a good result. */
const attempt = async <T>(name: string, fn: () => Promise<T>, kept = "", said?: (v: T) => string): Promise<T | undefined> => {
  const t = Date.now();
  const note = (s: Omit<Step, "name" | "seconds">) => { const seconds = Math.round((Date.now() - t) / 1000); report.steps.push({ name, seconds, ...s }); return seconds; };
  try { const v = await fn(); console.log(`ok    ${name} ${note({ ok: true, result: said?.(v) })}s`); return v; }
  catch (e) { note({ ok: false, error: clean(`${e} ${(e as { cause?: { code?: string } })?.cause?.code ?? ""}`), result: kept }); console.warn(`FAIL  ${name}: ${e}`); return undefined; }
};

const boards = new Map(store.boards().filter((b) => ADAPTERS[b.ats]).map((b) => [boardKey(b), b]));
const before = boards.size;
const prevCurated = store.curated();
const sponsors = store.sponsors();
const count = (x: { length: number }) => `${x.length.toLocaleString("en-GB")} entries`, names = (s: { names: string[] }) => count(s.names);
const oldList = (cc: string) => (sponsors[cc] ? `so the list from ${sponsors[cc].fetched} was kept` : "and there is no earlier list to use");
const KEPT = "so the previous entries were kept", BOARDS = "so no new boards came from it", visitedBefore = new Set(Object.keys(store.finder().checked));

// Companies that so far appear only in a feed, but whose website is known.
const direct = new Set(store.jobs().filter((j) => !FEEDS.has(j.board.split(":")[0]!)).map((j) => companyId(j.company)));
const feedOnly = store.companies().filter((c) => c.website && c.open > 0 && !direct.has(companyId(c.name))).map((c) => ({ name: c.name, website: c.website!, country: c.countries[0] ?? "US", from: "feeds" }));
const jobsIn = Object.fromEntries(Object.entries(store.meta()?.byCountry ?? {}).map(([k, v]) => [k, v.jobs]));

const [finder, can, usa, irl, gb, ned, jd, com, s1, s2] = await Promise.all([
  attempt("Company finder", () => findBoards(store.finder(), feedOnly, jobsIn, Number(process.env.FINDER_LIMIT ?? 300), 8, movedBoards([...boards.values()])), BOARDS), attempt("Canadian work permit list", () => ca(sponsors.CA), oldList("CA"), names), attempt("US H-1B data", us, oldList("US"), names), attempt("Irish permits", ie, oldList("IE"), names),
  attempt("UK register", uk, oldList("GB"), names), attempt("Dutch register", nl, oldList("NL"), names), attempt("Japan Dev", () => japanDev(prevCurated, Number(process.env.JAPAN_LIMIT ?? 500)), KEPT, (v) => count(v.curated)),
  attempt("Community list", community, KEPT, (v) => count(v.curated)), attempt("Board directory", storesignal, BOARDS, count), attempt("Extra boards list", aggregator, BOARDS, count),
]);
if (gb) sponsors.GB = gb;
if (ned) sponsors.NL = ned;
if (can) sponsors.CA = can;
if (usa) sponsors.US = usa;
if (irl) sponsors.IE = irl;
if (finder) {
  store.saveFinder(finder.state);
  report.finder = { visited: Object.keys(finder.state.checked).filter((h) => !visitedBefore.has(h)).length, found: finder.boards.length };
  // The finder renews its lists every 14 days and only dates them when all of them loaded.
  if (!finder.state.listed || Date.now() - +new Date(finder.state.listed) > 15 * 864e5) report.steps.push({ name: "Company lists for the finder", ok: false, seconds: 0, error: "not every list loaded", result: "so the companies already known were used" });
}

const add = (b: { ats: string; slug: string; name: string }, website?: string) => {
  const key = boardKey(b), old = boards.get(key);
  if (old) { if (!old.name && b.name) old.name = b.name; if (website) old.website = website; return; }
  boards.set(key, { ats: b.ats, slug: b.slug, name: b.name, url: ADAPTERS[b.ats]!.boardUrl(b.slug), ...(website && { website }) } satisfies Board);
};
// Case differs between lists ("Stripe" / "stripe"); only Lever slugs are case-sensitive.
const known = new Set([...boards.values()].map((b) => boardKey(b).toLowerCase()));
for (const s of [...(s1 ?? []), ...(com?.boards ?? []), ...(jd?.boards ?? []), ...(finder?.boards ?? []), ...(s2 ?? [])]) {
  const k = boardKey(s).toLowerCase();
  if (known.has(k) && !boards.has(boardKey(s))) continue;
  known.add(k); add(s);
}

const extra: Curated[] = [];
const file = "data/companies.extra.csv";
if (existsSync(file)) for (const r of csvObjects(readFileSync(file, "utf8"))) {
  if (!r.company_name) continue;
  if (r.ats && ADAPTERS[r.ats]) {
    add({ ats: r.ats, slug: r.slug || "feed", name: r.company_name }, r.website);
    boards.get(boardKey({ ats: r.ats, slug: r.slug || "feed" }))!.name = r.company_name; // a name given by hand beats the board's own
  }
  for (const cc of (r.visa_countries ?? "").split(/\s+/).filter(Boolean)) extra.push({ name: r.company_name, country: cc, source: "Added by hand", url: r.note_url || r.website || "", certain: true, website: r.website });
}
for (const f of FEEDS) add({ ats: f, slug: "feed", name: "" });

// TokyoDev's company page refuses GitHub's servers, so the companies saved from it in December 2026 stay as they are.
const keep = (source: RegExp) => prevCurated.filter((c) => source.test(c.source));
const curated = [...(jd?.curated ?? keep(/Japan Dev/)), ...keep(/TokyoDev/), ...(com?.curated ?? keep(/Community/)), ...extra];
store.saveSponsors(sponsors);
store.saveCurated(curated);
store.saveBoards([...boards.values()]);
console.log(`boards ${before} -> ${boards.size}; sponsors ${Object.entries(sponsors).map(([k, v]) => `${k}:${v.names.length}`).join(" ")}; curated ${curated.length} (${curated.filter((c) => c.certain).length} certain)`);
report.boardsBefore = before; report.boardsAfter = boards.size;
if (!boards.size) report.fatal = "no hiring boards are known, so there is nothing to scan";
store.savePrepareReport(report);
if (!boards.size) process.exit(1);
