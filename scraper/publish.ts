import { rmSync } from "node:fs";
import { regionOf } from "../shared/countries.ts";
import type { Board, Company, Job, Meta } from "../shared/types.ts";
import type { Identity } from "./identity.ts";
import { slugRegion, write, type ShardResult } from "./store.ts";

const OUT = process.env.PUBLIC_DIR ?? "web/public/data";

/** Writes the trimmed files the site loads. Internal fields stay behind. */
export function publish(jobs: Job[], companies: Company[], boards: Board[], results: ShardResult[], who: (name: string) => Identity, previous?: Meta, quiet: Partial<Company>[] = []): Meta {
  rmSync(OUT, { recursive: true, force: true });
  const files: Record<string, string> = {};
  for (const [slug, list] of Map.groupBy(jobs, (j) => slugRegion(j.places[0]!.cc))) {
    files[slug] = regionOf(list[0]!.places[0]!.cc);
    write(`${OUT}/jobs/${slug}.json`, list.map(({ ad: _, v: _v, board, lastSeen: _l, ...j }) => ({ ...j, src: board.split(":")[0], company: who(j.company).name, cid: who(j.company).id })));
  }
  const byCountry: Meta["byCountry"] = {};
  const seen = new Map<string, Set<string>>();
  for (const j of jobs) for (const cc of new Set(j.places.map((p) => p.cc))) {
    const s = (byCountry[cc] ??= { jobs: 0, companies: 0, visa: 0, english: 0 });
    s.jobs++;
    if (j.visa.s === "stated" || j.visa.s === "sponsor" || j.visa.s === "past") s.visa++;
    if (j.lang?.s === "english" || j.lang?.s === "plus") s.english++;
    const set = seen.get(cc) ?? new Set(); set.add(who(j.company).id); seen.set(cc, set);
    s.companies = set.size;
  }
  const scanned = [...Map.groupBy(results, (r) => r.key.split(":")[0]!)].map(([source, rs]) => ({ source, boards: rs.length, ok: rs.filter((r) => r.ok).length, failed: rs.filter((r) => !r.ok).length, jobs: rs.reduce((n, r) => n + r.jobs.length, 0) })).sort((a, b) => b.jobs - a.jobs);
  // A republish without a scan keeps the last scan's date and source figures.
  const sources = results.length ? scanned : previous?.sources ?? [];
  const updatedAt = results.length || !previous ? new Date().toISOString() : previous.updatedAt;
  const meta: Meta = { updatedAt, jobs: jobs.length, companies: companies.length, boardsTracked: boards.length, byCountry, sources };
  const usOnly = (c: Company) => !c.open && !!c.us;
  write(`${OUT}/companies.json`, companies.filter((c) => !usOnly(c)));
  write(`${OUT}/companies-us.json`, companies.filter(usOnly));
  write(`${OUT}/companies-quiet.json`, quiet);
  write(`${OUT}/meta.json`, { ...meta, files });
  return meta;
}
