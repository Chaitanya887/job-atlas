/** Step 1: refresh sponsor registers and grow the list of boards. A source that fails keeps its previous data. */
import { existsSync, readFileSync } from "node:fs";
import type { Board } from "../shared/types.ts";
import { boardKey } from "../shared/types.ts";
import { ADAPTERS } from "./adapters/index.ts";
import { csvObjects } from "./csv.ts";
import { aggregator, storesignal } from "./sources/seeds.ts";
import { community, japanDev, nl, tokyoDev, uk } from "./sources/sponsors.ts";
import { store, type Curated } from "./store.ts";

const attempt = async <T>(name: string, fn: () => Promise<T>): Promise<T | undefined> => {
  const t = Date.now();
  try { const v = await fn(); console.log(`ok    ${name} ${((Date.now() - t) / 1000).toFixed(0)}s`); return v; }
  catch (e) { console.warn(`FAIL  ${name}: ${e}`); return undefined; }
};

const boards = new Map(store.boards().map((b) => [boardKey(b), b]));
const before = boards.size;
const prevCurated = store.curated();
const sponsors = store.sponsors();

const [gb, ned, jd, td, com, s1, s2] = await Promise.all([
  attempt("UK register", uk), attempt("Dutch register", nl), attempt("Japan Dev", () => japanDev(prevCurated, Number(process.env.JAPAN_LIMIT ?? 500))),
  attempt("TokyoDev", tokyoDev), attempt("community list", community), attempt("board directory", storesignal), attempt("extra boards", aggregator),
]);
if (gb) sponsors.GB = gb;
if (ned) sponsors.NL = ned;

const add = (b: { ats: string; slug: string; name: string }, website?: string) => {
  const key = boardKey(b), old = boards.get(key);
  if (old) { if (!old.name && b.name) old.name = b.name; if (website) old.website = website; return; }
  boards.set(key, { ats: b.ats, slug: b.slug, name: b.name, url: ADAPTERS[b.ats]!.boardUrl(b.slug), ...(website && { website }) } satisfies Board);
};
// Case differs between lists ("Stripe" / "stripe"); only Lever slugs are case-sensitive.
const known = new Set([...boards.values()].map((b) => boardKey(b).toLowerCase()));
for (const s of [...(s1 ?? []), ...(com?.boards ?? []), ...(jd?.boards ?? []), ...(s2 ?? [])]) {
  const k = boardKey(s).toLowerCase();
  if (known.has(k) && !boards.has(boardKey(s))) continue;
  known.add(k); add(s);
}

const extra: Curated[] = [];
const file = "data/companies.extra.csv";
if (existsSync(file)) for (const r of csvObjects(readFileSync(file, "utf8"))) {
  if (!r.company_name) continue;
  if (r.ats && ADAPTERS[r.ats]) add({ ats: r.ats, slug: r.slug || "feed", name: r.company_name }, r.website);
  for (const cc of (r.visa_countries ?? "").split(/\s+/).filter(Boolean)) extra.push({ name: r.company_name, country: cc, source: "Added by hand", url: r.note_url || r.website || "", certain: true, website: r.website });
}
for (const f of ["arbeitnow", "himalayas"]) add({ ats: f, slug: "feed", name: "" });

const keep = (source: RegExp) => prevCurated.filter((c) => source.test(c.source));
const curated = [...(jd?.curated ?? keep(/Japan Dev/)), ...(td ?? keep(/TokyoDev/)), ...(com?.curated ?? keep(/Community/)), ...extra];
store.saveSponsors(sponsors);
store.saveCurated(curated);
store.saveBoards([...boards.values()]);
console.log(`boards ${before} -> ${boards.size}; sponsors ${Object.entries(sponsors).map(([k, v]) => `${k}:${v.names.length}`).join(" ")}; curated ${curated.length} (${curated.filter((c) => c.certain).length} certain)`);
if (!boards.size) process.exit(1);
