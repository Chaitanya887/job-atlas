/** Step 3: combine shards with yesterday's data, attach sponsor evidence, publish. */
import { readFileSync } from "node:fs";
import { boardKey } from "../shared/types.ts";
import { FEEDS } from "./adapters/index.ts";
import { resolveCompanies } from "./identity.ts";
import { store } from "./store.ts";
import { buildCompanies, checkDrop, mergeJobs, SponsorIndex, updateBoards } from "./pipeline.ts";
import { publish } from "./publish.ts";

const today = new Date().toISOString().slice(0, 10);
const results = store.shards().flatMap((s) => s.results);
const prev = store.jobs();
const curated = store.curated();
// Every name in use, with its website when known, decides which names are one company.
const siteOf = new Map(store.boards().filter((b) => b.website).map((b) => [boardKey(b), b.website]));
const who = resolveCompanies([
  ...[...prev, ...results.flatMap((r) => r.jobs)].map((j) => ({ name: j.company, jobs: 1, website: FEEDS.has(j.board.split(":")[0]!) ? undefined : siteOf.get(j.board) })),
  ...results.flatMap((r) => Object.entries(r.about ?? {}).map(([name, v]) => ({ name, jobs: 0, website: v.website }))),
  ...curated.filter((c) => c.certain).map((c) => ({ name: c.name, jobs: 0, website: c.website })),
]);
const jobs = mergeJobs(prev, results, today, who);
checkDrop(prev.length, jobs.length, process.env.ALLOW_DROP === "1");

const boards = updateBoards(store.boards(), results, jobs, today);
const index = new SponsorIndex(store.sponsors(), curated);
for (const j of jobs) j.visa = index.label(j, who(j.company).aliases);
const famous = readFileSync("data/well-known.txt", "utf8").split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
const companies = buildCompanies(jobs, boards, index, curated, results, famous, today, who);

store.saveBoards(boards);
store.saveJobs(jobs);
store.saveCompanies(companies);
const meta = publish(jobs, companies, boards, results, who, store.meta());
store.saveMeta(meta);
console.log(`published ${meta.jobs} jobs, ${meta.companies} companies from ${meta.boardsTracked} boards`);
for (const [cc, v] of Object.entries(meta.byCountry).sort((a, b) => b[1].jobs - a[1].jobs)) console.log(`  ${cc} jobs=${v.jobs} companies=${v.companies} visa=${v.visa}`);
