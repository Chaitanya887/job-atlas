/** Step 3: combine shards with yesterday's data, attach sponsor evidence, publish. */
import { readFileSync } from "node:fs";
import { store } from "./store.ts";
import { buildCompanies, checkDrop, mergeJobs, SponsorIndex, updateBoards } from "./pipeline.ts";
import { publish } from "./publish.ts";

const today = new Date().toISOString().slice(0, 10);
const results = store.shards().flatMap((s) => s.results);
const prev = store.jobs();
const jobs = mergeJobs(prev, results, today);
checkDrop(prev.length, jobs.length, process.env.ALLOW_DROP === "1");

const boards = updateBoards(store.boards(), results, jobs, today);
const curated = store.curated();
const index = new SponsorIndex(store.sponsors(), curated);
for (const j of jobs) j.visa = index.label(j);
const famous = readFileSync("data/well-known.txt", "utf8").split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
const companies = buildCompanies(jobs, boards, index, curated, results, famous, today);

store.saveBoards(boards);
store.saveJobs(jobs);
store.saveCompanies(companies);
const meta = publish(jobs, companies, boards, results, store.meta());
store.saveMeta(meta);
console.log(`published ${meta.jobs} jobs, ${meta.companies} companies from ${meta.boardsTracked} boards`);
for (const [cc, v] of Object.entries(meta.byCountry).sort((a, b) => b[1].jobs - a[1].jobs)) console.log(`  ${cc} jobs=${v.jobs} companies=${v.companies} visa=${v.visa}`);
