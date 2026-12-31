/** The only module that knows where data lives. Swap this file to move to a database. */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { REMOTE_CODE, regionOf } from "../shared/countries.ts";
import type { Board, Company, Job, Meta } from "../shared/types.ts";
import type { PrepareReport, ScanStats } from "./log.ts";

const DIR = process.env.STATE_DIR ?? "state";
const SHARDS = process.env.SHARD_DIR ?? "shards";
const read = <T>(p: string, fallback: T): T => (existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as T) : fallback);
/** Written beside the target and then renamed, so a crash never leaves half a file. */
const put = (p: string, text: string) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(`${p}.tmp`, text); renameSync(`${p}.tmp`, p); };
export const write = (p: string, v: unknown) => put(p, JSON.stringify(v));
/** One item per line keeps the files readable on GitHub. */
const writeLines = (p: string, v: unknown[]) => put(p, "[\n" + v.map((x) => JSON.stringify(x)).join(",\n") + "\n]\n");

export const slugRegion = (cc: string) => (cc === REMOTE_CODE ? "remote" : regionOf(cc).toLowerCase().replace(/[^a-z]+/g, "-"));

/** country code -> normalised names of licensed sponsors */
export type Sponsors = Record<string, { source: string; url: string; names: string[]; fetched: string }>;
export interface Curated { name: string; country: string; source: string; url: string; certain: boolean; website?: string; fetched?: string }

/** Companies whose own sites are searched for a hiring board, and when each site was last visited. */
export interface FinderState { listed: string; /** how many countries were covered when the lists were read */ countries?: number; companies: { name: string; website: string; country: string; from: string }[]; checked: Record<string, string> }

export interface ShardResult {
  key: string; ok: boolean; error?: string; total: number; jobs: Job[];
  name?: string; about?: Record<string, { about?: string; website?: string }>;
  /** company boards that a feed's ads link to */
  found?: { ats: string; slug: string; name: string }[];
  /** ids of jobs that left the feed and whose page says the ad was removed */
  gone?: string[];
}
export interface Shard { ats: string; results: ShardResult[]; stats?: ScanStats }
/** One source's damaged file must not lose the others: it is skipped, and named so the log can say so. */
export function readShards(dir: string): { shards: Shard[]; damaged: string[] } {
  const shards: Shard[] = [], damaged: string[] = [];
  for (const f of existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")) : []) {
    try {
      const s = JSON.parse(readFileSync(join(dir, f), "utf8")) as Shard;
      if (!s?.ats || !Array.isArray(s.results)) throw new Error("not a results file");
      shards.push(s);
    } catch (e) { console.warn(`skipped ${f}: ${e}`); damaged.push(basename(f, ".json")); }
  }
  return { shards, damaged };
}

export const store = {
  boards: () => read<Board[]>(join(DIR, "boards.json"), []),
  saveBoards: (v: Board[]) => writeLines(join(DIR, "boards.json"), v),
  sponsors: () => read<Sponsors>(join(DIR, "sponsors.json"), {}),
  saveSponsors: (v: Sponsors) => write(join(DIR, "sponsors.json"), v),
  curated: () => read<Curated[]>(join(DIR, "curated.json"), []),
  saveCurated: (v: Curated[]) => writeLines(join(DIR, "curated.json"), v),
  jobs(): Job[] {
    const d = join(DIR, "jobs");
    return existsSync(d) ? readdirSync(d).filter((f) => f.endsWith(".json")).flatMap((f) => read<Job[]>(join(d, f), [])) : [];
  },
  saveJobs(jobs: Job[]) {
    const d = join(DIR, "jobs");
    if (existsSync(d)) for (const f of readdirSync(d)) if (f.endsWith(".json")) rmSync(join(d, f));
    for (const [r, list] of Map.groupBy(jobs, (j) => slugRegion(j.places[0]!.cc))) writeLines(join(d, `${r}.json`), list);
  },
  companies: () => read<Company[]>(join(DIR, "companies.json"), []),
  saveCompanies: (v: Company[]) => writeLines(join(DIR, "companies.json"), v),
  finder: () => read<FinderState>(join(DIR, "finder.json"), { listed: "", companies: [], checked: {} }),
  saveFinder: (v: FinderState) => write(join(DIR, "finder.json"), v),
  meta: () => read<Meta | undefined>(join(DIR, "meta.json"), undefined),
  saveMeta: (v: Meta) => write(join(DIR, "meta.json"), v),
  logs: join(DIR, "logs"),
  /** job counts of recent scans, until they are in the history on main */
  scans: join(DIR, "scans"),
  /** Passed from prepare.ts to merge.ts, which removes it once it is in the log. */
  prepareReport: () => read<PrepareReport | undefined>(join(DIR, "prepare-report.json"), undefined),
  savePrepareReport: (v: PrepareReport) => write(join(DIR, "prepare-report.json"), v),
  clearPrepareReport: () => rmSync(join(DIR, "prepare-report.json"), { force: true }),
  saveShard: (name: string, v: Shard) => write(join(SHARDS, `${name}.json`), v),
  shards: () => readShards(SHARDS),
};
