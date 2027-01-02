/** Step 3: combine shards with yesterday's data, attach sponsor evidence, publish. */
import { readFileSync } from "node:fs";
import { continentOf } from "../shared/countries.ts";
import { boardKey, type Job } from "../shared/types.ts";
import { ADAPTERS, FEEDS } from "./adapters/index.ts";
import { isPaidTask } from "./classify/role.ts";
import { recheckVisa } from "./classify/visa.ts";
import { csvObjects } from "./csv.ts";
import { resolveCompanies } from "./identity.ts";
import { publishHistory } from "./history.ts";
import { clean, groupErrors, record, runInfo } from "./log.ts";
import { agesOf, check, countJobs, countPages, pickJobs, saveCounts } from "./scans.ts";
import { store, type Shard } from "./store.ts";
import { buildCompanies, checkDrop, distrustEmptyFeeds, mergeJobs, quietCompanies, SponsorIndex, unreadCompanies, updateBoards } from "./pipeline.ts";
import { publish } from "./publish.ts";

const today = new Date().toISOString().slice(0, 10);
const { shards, damaged } = store.shards();
// Jobs from a source that has been removed go with it.
const prev = store.jobs().filter((j) => ADAPTERS[j.board.split(":")[0]!]), before = store.meta();
const results = distrustEmptyFeeds(prev, shards.flatMap((s) => s.results));
let now: Job[] = [], companyCount = 0, addedBoards = 0;

/** Writes the day's log. Republishing stored data without a scan is not a scan day, so it writes nothing. */
function log(stopped?: string) {
  const prepare = store.prepareReport();
  if (!shards.length && !damaged.length && !prepare) return;
  const source = (key: string) => key.split(":")[0]!;
  const tally = (jobs: Job[], by: (j: Job) => string[]) => jobs.reduce<Record<string, number>>((m, j) => { for (const k of new Set(by(j))) m[k] = (m[k] ?? 0) + 1; return m; }, {});
  const was = tally(prev, (j) => [source(j.board)]), is = tally(now, (j) => [source(j.board)]), countries = (jobs: Job[]) => tally(jobs, (j) => j.places.map((p) => p.cc));
  const had = new Set(prev.map((j) => j.id)), has = new Set(now.map((j) => j.id)), fresh = now.filter((j) => !had.has(j.id)), gone = prev.filter((j) => !has.has(j.id));
  const added = tally(fresh, (j) => [source(j.board)]), removed = tally(gone, (j) => [source(j.board)]);
  const run = record(store.logs, {
    at: new Date().toISOString(), ...runInfo(), full: shards.some((s) => s.stats?.full), published: !stopped, ...(stopped && { stopped }),
    jobsBefore: prev.length, jobsAfter: now.length, added: fresh.length, removed: gone.length, continents: tally(now, (j) => j.places.map((p) => continentOf(p.cc) ?? "Remote")), companies: companyCount, countriesBefore: countries(prev), countries: countries(now), boardsAdded: addedBoards, prepare, damaged,
    // A run by hand may cover a few sources on purpose; the daily scan and scan-all.sh set EXPECT_ALL.
    missing: process.env.EXPECT_ALL ? Object.keys(ADAPTERS).filter((k) => !shards.some((s) => s.ats === k) && !damaged.some((d) => d.startsWith(`${k}-`))) : [],
    sources: [...Map.groupBy(shards, (s) => s.ats)].map(([ats, parts]) => {
      const rs = results.filter((r) => source(r.key) === ats), bad = rs.filter((r) => !r.ok), sum = (get: (s: NonNullable<Shard["stats"]>) => number) => parts.reduce((n, p) => n + (p.stats ? get(p.stats) : 0), 0);
      const due = sum((x) => x.due) || rs.length, crash = parts.find((p) => p.stats?.crash)?.stats!.crash;
      return { source: ats, due, read: rs.length, failed: bad.length, missed: due - rs.length, withJobs: sum((x) => x.withJobs), withJobsMissed: sum((x) => x.withJobsMissed), found: rs.reduce((n, r) => n + r.jobs.length, 0),
        siteBefore: was[ats] ?? 0, siteAfter: is[ats] ?? 0, added: added[ats] ?? 0, removed: removed[ats] ?? 0, minutes: sum((x) => x.minutes), finished: parts.every((p) => p.stats?.finished ?? true), texts: sum((x) => x.texts), textsFailed: sum((x) => x.textsFailed), ...(crash && { crash }), errors: groupErrors(bad) };
    }),
  });
  // The dashboard is an extra. Whatever goes wrong with it, the jobs still go out.
  let picks: ReturnType<typeof pickJobs> | undefined;
  if (!stopped) extra("choose new jobs for the daily report", () => { picks = pickJobs(prev, now, who, today); });
  if (!stopped) extra("count this scan for the dashboard", () => {
    const counts = { ...countJobs(prev, now, who), ages: agesOf(prev, now, today) }, checks = check(counts, run);
    if (checks.length) console.log(`::warning::The scan's numbers don't add up. ${checks.join(" ")}`);
    saveCounts(store.scans, run, { ...counts, pages: countPages(boards), ...(picks && { picks }), checks });
  });
  store.clearPrepareReport();
}
function extra(what: string, f: () => void) {
  try { f(); } catch (e) { console.log(`::warning::Couldn't ${what}: ${clean(e, 250)}`); }
}
process.on("uncaughtExceptionMonitor", (e) => log(clean(String(e).replace(/^Error: (refusing to publish: )?/, "").replace(/ Set ALLOW_DROP.*/, " If that is real, run the scan again with \"Publish even if the job count falls sharply\"."), 250)));
const curated = store.curated();
// Every name in use, with its website when known, decides which names are one company.
const siteOf = new Map(store.boards().filter((b) => b.website).map((b) => [boardKey(b), b.website]));
const who = resolveCompanies([
  ...[...prev, ...results.flatMap((r) => r.jobs)].map((j) => ({ name: j.company, jobs: 1, website: FEEDS.has(j.board.split(":")[0]!) ? undefined : siteOf.get(j.board) })),
  ...results.flatMap((r) => Object.entries(r.about ?? {}).map(([name, v]) => ({ name, jobs: 0, website: v.website }))),
  ...curated.filter((c) => c.certain).map((c) => ({ name: c.name, jobs: 0, website: c.website })),
]);
const jobs = now = mergeJobs(prev, results, today, who);
for (const j of jobs) { if (isPaidTask(j.title, j.company)) j.task = true; else delete j.task; }
checkDrop(prev.length, jobs.length, process.env.ALLOW_DROP === "1");

// Boards that feed ads link to join the list and are read from the next run on.
const listed = store.boards(), listedAtStart = listed.length, have = new Set(listed.map((b) => boardKey(b).toLowerCase()));
for (const s of results.flatMap((r) => r.found ?? [])) {
  const k = boardKey(s).toLowerCase();
  if (!have.has(k)) { have.add(k); listed.push({ ...s, url: ADAPTERS[s.ats]!.boardUrl(s.slug) }); }
}
addedBoards = listed.length - listedAtStart;
const boards = updateBoards(listed, results, jobs, today);
const index = new SponsorIndex(store.sponsors(), curated);
for (const j of jobs) { if (j.ad) j.ad = recheckVisa(j.ad); j.visa = index.label(j, who(j.company).aliases); }
const famous = readFileSync("data/well-known.txt", "utf8").split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
const companies = buildCompanies(jobs, boards, index, curated, results, famous, today, who);

store.saveBoards(boards);
store.saveJobs(jobs);
store.saveCompanies(companies);
companyCount = companies.length;
const quiet = quietCompanies(jobs, boards, companies, index, who);
// The hand-made list has the best links, so it goes first. Of the finder's lists only Wikidata's may be republished freely.
const sites = [
  ...csvObjects(readFileSync("data/careers.csv", "utf8")).map((c) => ({ name: c.company ?? "", website: c.website ?? "", careers: c.careers_url })),
  ...boards.filter((b) => b.lastOk && b.website && b.name).map((b) => ({ name: b.name, website: b.website! })),
  ...store.finder().companies.filter((c) => c.from === "Wikidata"),
];
const meta = publish(jobs, companies, boards, results, who, before, [...quiet, ...unreadCompanies(jobs, [...companies, ...quiet], sites, index, who)]);
store.saveMeta(meta);
console.log(`published ${meta.jobs} jobs, ${meta.companies} companies from ${meta.boardsTracked} boards`);
for (const [cc, v] of Object.entries(meta.byCountry).sort((a, b) => b[1].jobs - a[1].jobs)) console.log(`  ${cc} jobs=${v.jobs} companies=${v.companies} visa=${v.visa}`);

log();
extra("write the dashboard's data", () => console.log(`dashboard: ${publishHistory(store.logs, process.env.HISTORY_DIR ?? "history", store.scans, `${process.env.PUBLIC_DIR ?? "web/public/data"}/scans`)} scans`));
