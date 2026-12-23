/** The only module that knows where data lives. Swap this file to move to a database. */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { REMOTE_CODE, regionOf } from "../shared/countries.ts";
import type { Board, Company, Job, Meta } from "../shared/types.ts";

const DIR = process.env.STATE_DIR ?? "state";
const SHARDS = process.env.SHARD_DIR ?? "shards";
const read = <T>(p: string, fallback: T): T => (existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as T) : fallback);
export const write = (p: string, v: unknown) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, JSON.stringify(v)); };
/** One item per line keeps the files readable on GitHub. */
const writeLines = (p: string, v: unknown[]) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, "[\n" + v.map((x) => JSON.stringify(x)).join(",\n") + "\n]\n"); };

export const slugRegion = (cc: string) => (cc === REMOTE_CODE ? "remote" : regionOf(cc).toLowerCase().replace(/[^a-z]+/g, "-"));

/** country code -> normalised names of licensed sponsors */
export type Sponsors = Record<string, { source: string; url: string; names: string[]; fetched: string }>;
export interface Curated { name: string; country: string; source: string; url: string; certain: boolean; website?: string; fetched?: string }

export interface ShardResult {
  key: string; ok: boolean; error?: string; total: number; jobs: Job[];
  name?: string; about?: Record<string, { about?: string; website?: string }>;
}
export interface Shard { ats: string; results: ShardResult[] }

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
  saveCompanies: (v: Company[]) => writeLines(join(DIR, "companies.json"), v),
  meta: () => read<Meta | undefined>(join(DIR, "meta.json"), undefined),
  saveMeta: (v: Meta) => write(join(DIR, "meta.json"), v),
  saveShard: (name: string, v: Shard) => write(join(SHARDS, `${name}.json`), v),
  shards: (): Shard[] => (existsSync(SHARDS) ? readdirSync(SHARDS).filter((f) => f.endsWith(".json")).map((f) => read<Shard>(join(SHARDS, f), { ats: "", results: [] })) : []),
};
