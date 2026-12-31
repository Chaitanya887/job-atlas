import type { Board, Company, Job, Role, Visa } from "../shared/types.ts";
import { boardKey } from "../shared/types.ts";
import { fold, looseName, normName, prettySlug } from "./classify/text.ts";
import { FEEDS, NEWEST_ONLY } from "./adapters/index.ts";
import { companyId, type Identity } from "./identity.ts";
import type { Curated, ShardResult, Sponsors } from "./store.ts";

const DAY = 864e5;
const age = (from: string, to: string) => (+new Date(to) - +new Date(from)) / DAY;
export const STALE_DAYS = 7;

export function mergeJobs(prev: Job[], results: ShardResult[], today: string, who: Who = alone): Job[] {
  const loaded = new Set(results.filter((r) => r.ok).map((r) => r.key));
  const failed = new Set(results.filter((r) => !r.ok).map((r) => r.key));
  const gone = new Set(results.flatMap((r) => r.gone ?? []));
  const jobs = new Map<string, Job>();
  for (const j of prev) {
    if (gone.has(j.id)) continue;
    const days = NEWEST_ONLY[j.board.split(":")[0]!];
    if (days) {
      // Newer than the oldest one in the feed, but no longer in it: that job was taken down.
      const oldest = results.find((r) => r.ok && r.key === j.board)?.jobs.map((x) => x.posted ?? today).sort()[0], posted = j.posted ?? j.firstSeen;
      if (age(posted, today) <= days && !(oldest && posted > oldest)) jobs.set(j.id, j);
      continue;
    }
    if (loaded.has(j.board)) continue; // the board loaded, so its new list is the truth
    // Failed or not reached today: keep for up to a week, and flag only real failures.
    if (age(j.lastSeen, today) <= STALE_DAYS) jobs.set(j.id, { ...j, ...((failed.has(j.board) || j.stale) && { stale: true }) });
  }
  for (const r of results) for (const j of r.jobs) jobs.set(j.id, j);
  return dedupe([...jobs.values()], who);
}

/** A feed with this many jobs does not run dry overnight; an empty answer means something broke on its side. */
export const FEED_HAD_JOBS = 20;
/** Turns such an empty answer into a failure, so the feed's jobs are kept like those of any board that didn't load. */
export function distrustEmptyFeeds(prev: Job[], results: ShardResult[]): ShardResult[] {
  const had = Map.groupBy(prev, (j) => j.board);
  return results.map((r) => {
    const n = had.get(r.key)?.length ?? 0;
    return r.ok && !r.jobs.length && n >= FEED_HAD_JOBS && FEEDS.has(r.key.split(":")[0]!) ? { ...r, ok: false, error: `It answered, but without any matching jobs. It had ${n} before, and those were kept` } : r;
  });
}

/** Same company, title and places is one job. Direct boards beat feeds, then the newest wins. */
function dedupe(jobs: Job[], who: Who): Job[] {
  const feed = (j: Job) => FEEDS.has(j.board.split(":")[0]!);
  const rank = [...jobs].sort((a, b) => Number(feed(a)) - Number(feed(b)) || Number(!!a.stale) - Number(!!b.stale) || (b.posted ?? "").localeCompare(a.posted ?? "") || a.id.localeCompare(b.id));
  const seen = new Set<string>();
  return rank.filter((j) => {
    const base = `${who(j.company).id}|${fold(j.title).replace(/\(.*?\)/g, "").replace(/\W+/g, " ").trim() || j.title}`;
    const key = `${base}|${j.places.map((p) => p.cc + p.name).sort()}`;
    // Feeds often shorten the location, so compare them by country only.
    const loose = j.places.map((p) => `${base}~${p.cc}`);
    if (seen.has(key) || (feed(j) && loose.some((k) => seen.has(k)))) return false;
    seen.add(key); loose.forEach((k) => seen.add(k));
    return true;
  });
}

export function checkDrop(before: number, after: number, allow = false) {
  if (!allow && before > 500 && after < before * 0.6) throw new Error(`refusing to publish: jobs fell from ${before} to ${after}. Set ALLOW_DROP=1 if this is real.`);
}

export function updateBoards(boards: Board[], results: ShardResult[], jobs: Job[], today: string): Board[] {
  const byKey = new Map(results.map((r) => [r.key, r]));
  const live = new Set(jobs.map((j) => j.board));
  return boards.map((b) => {
    const r = byKey.get(boardKey(b));
    if (!r) return b;
    if (!r.ok) return { ...b, fails: (b.fails ?? 0) + 1 };
    const { fails: _, ...rest } = b;
    return { ...rest, name: b.name || r.name || "", lastOk: today, relevant: r.jobs.length > 0 || live.has(boardKey(b)) };
  });
}

type Evidence = Company["evidence"][number];
/** These lists show who got approvals in earlier years, not who holds a licence today. */
const PAST = new Set(["US", "IE", "CA"]);
export class SponsorIndex {
  #exact = new Map<string, Set<string>>();
  #loose = new Map<string, Set<string>>();
  #firstWord = new Map<string, Map<string, number>>();
  #curated = new Map<string, Curated[]>();
  #cache = new Map<string, Evidence[]>();
  constructor(private sponsors: Sponsors, curated: Curated[]) {
    for (const [cc, { names }] of Object.entries(sponsors)) {
      const uniq = new Set(names), first = new Map<string, number>();
      for (const n of uniq) { const w = n.split(" ")[0]!; first.set(w, (first.get(w) ?? 0) + 1); }
      this.#exact.set(cc, uniq); this.#firstWord.set(cc, first);
      this.#loose.set(cc, new Set([...uniq].map(looseName).filter((n) => n.length >= 5)));
    }
    for (const c of curated) { const k = normName(c.name); this.#curated.set(k, [...(this.#curated.get(k) ?? []), c]); }
  }
  /** All evidence for a company, in any country. */
  evidence(company: string): Evidence[] {
    const n = normName(company);
    let out = this.#cache.get(n);
    if (out) return out;
    out = [];
    for (const [cc, s] of Object.entries(this.sponsors)) {
      const exact = this.#exact.get(cc)!.has(n);
      const loose = looseName(company);
      // "Spring" could be any of dozens of unrelated firms starting with that word.
      const vague = n.length < 4 || (!n.includes(" ") && (this.#firstWord.get(cc)!.get(n) ?? 0) > 6);
      if (exact || (loose.length >= 5 && this.#loose.get(cc)!.has(loose))) out.push({ country: cc, source: s.source, url: s.url, certain: exact && !vague, ...(PAST.has(cc) && { past: true }) });
    }
    for (const c of this.#curated.get(n) ?? []) if (c.certain || !/Japan Dev/.test(c.source)) out.push({ country: c.country, source: c.source, url: c.url, certain: c.certain });
    this.#cache.set(n, out);
    return out;
  }
  /** Evidence under any of a company's names, strongest first, one line per source and country. */
  evidenceFor(names: string[]): Evidence[] {
    const best = new Map<string, Evidence>();
    for (const e of names.flatMap((n) => this.evidence(n))) { const k = e.country + e.source; if (!best.has(k) || e.certain) best.set(k, e); }
    return [...best.values()].sort((a, b) => Number(b.certain) - Number(a.certain));
  }
  /** The ad's own words win; then sponsor evidence for the country the job is in. */
  label(j: Job, aliases: string[] = [j.company]): Visa {
    const ad = j.ad ?? { s: "unknown" as const };
    if (ad.s === "none" || ad.s === "stated") return ad;
    const local = this.evidenceFor(aliases).filter((e) => j.places.some((p) => p.cc === e.country));
    const sure = local.find((e) => e.certain && !e.past) ?? local.find((e) => e.certain);
    if (sure) return { s: sure.past ? "past" : "sponsor", e: sure.source };
    if (ad.s === "relocation") return ad;
    return local[0] ? { s: "possible", e: local[0].source } : { s: "unknown" };
  }
}

const top = <T>(xs: T[], n: number): T[] => [...Map.groupBy(xs, (x) => x)].sort((a, b) => b[1].length - a[1].length).slice(0, n).map(([k]) => k);
/** Companies whose job page works but has no matching job now. Without a stored name, the page's address gives it, and then sponsor evidence is only "possible". */
export function quietCompanies(jobs: Job[], boards: Board[], companies: Company[], index: SponsorIndex, who: Who = alone): Pick<Company, "id" | "name" | "website" | "about" | "careers" | "evidence">[] {
  const squash = (s: string) => companyId(s).replaceAll("-", ""), busy = new Set(jobs.map((j) => j.board));
  const ids = new Set(companies.map((c) => c.id)), names = new Set([...companies.map((c) => c.name), ...new Set(jobs.map((j) => j.company))].map(squash));
  const out: ReturnType<typeof quietCompanies> = [];
  // Boards with a proper name go first, so they win over a guess for the same company.
  for (const b of [...boards].sort((x, y) => Number(!x.name.trim()) - Number(!y.name.trim()))) {
    if (!b.lastOk || (b.fails ?? 0) >= 3 || FEEDS.has(b.ats) || busy.has(boardKey(b))) continue;
    const given = b.name.trim(), { id, name } = who(given || prettySlug(b.slug)), key = squash(name);
    if (id === "unknown" || ids.has(id) || names.has(key)) continue;
    ids.add(id); names.add(key);
    out.push({ id, name, website: b.website, about: b.about, careers: b.url, evidence: index.evidenceFor([name]).map((e) => (given ? e : { ...e, certain: false })) });
  }
  const proof = (c: { evidence: Evidence[] }) => (c.evidence.some((e) => e.certain) ? 0 : c.evidence.length ? 1 : 2);
  return out.sort((a, b) => proof(a) - proof(b) || a.name.localeCompare(b.name, "en"));
}
/** Known companies whose own career site we can't read. They are listed with a link, so they are not silently missing. */
export function unreadCompanies(jobs: Job[], listed: { id: string; name: string; website?: string }[], sites: { name: string; website: string; careers?: string }[], index: SponsorIndex, who: Who = alone) {
  const squash = (s: string) => companyId(looseName(s) || s).replaceAll("-", ""), host = (u = "") => (URL.canParse(u) ? new URL(u).hostname.replace(/^www\./, "") : "");
  const ids = new Set(listed.map((c) => c.id)), names = new Set([...listed.map((c) => c.name), ...new Set(jobs.map((j) => j.company))].map(squash)), hosts = new Set(listed.map((c) => host(c.website)));
  const out: (Pick<Company, "id" | "name" | "website" | "careers" | "evidence"> & { unread: true })[] = [];
  for (const s of sites) {
    const { id, name } = who(s.name.trim()), key = squash(name), h = host(s.website);
    if (!h || id === "unknown" || ids.has(id) || names.has(key) || hosts.has(h)) continue;
    ids.add(id); names.add(key); hosts.add(h);
    out.push({ id, name, website: s.website, careers: s.careers || s.website, evidence: index.evidenceFor([name]), unread: true });
  }
  return out;
}
type Who = (name: string) => Identity;
const alone: Who = (name) => ({ id: companyId(name), name, aliases: [name] });

export function buildCompanies(jobs: Job[], boards: Board[], index: SponsorIndex, curated: Curated[], results: ShardResult[], famous: string[], today: string, who: Who = alone): Company[] {
  const boardBy = new Map(boards.map((b) => [boardKey(b), b]));
  const info = new Map<string, { about?: string; website?: string }>();
  for (const r of results) for (const [name, v] of Object.entries(r.about ?? {})) {
    const k = who(name).id, old = info.get(k);
    info.set(k, { about: old?.about ?? v.about, website: old?.website ?? v.website });
  }
  // Remember what was learned on earlier days, when descriptions were read.
  const known = new Set(famous.map(normName));
  const out: Company[] = [];
  for (const [id, js] of Map.groupBy(jobs, (j) => who(j.company).id)) {
    const board = js.map((j) => boardBy.get(j.board)).find((b) => b && !FEEDS.has(b.ats));
    const i = info.get(id);
    if (board) { board.about ??= i?.about; board.website ??= i?.website; }
    const { name, aliases } = who(js[0]!.company);
    const evidence = index.evidenceFor(aliases);
    const stated = js.filter((j) => j.visa.s === "stated").length;
    const newWeek = js.filter((j) => age(j.posted ?? j.firstSeen, today) <= 7).length;
    const visaJobs = js.filter((j) => j.visa.s === "stated" || j.visa.s === "sponsor" || j.visa.s === "past").length;
    const refused = js.filter((j) => j.visa.s === "none").length;
    const isFamous = known.has(normName(name)) || [...known].some((k) => k.length > 4 && normName(name).startsWith(k + " "));
    // Small to mid-size, actively hiring, with real visa evidence, and not mostly refusing.
    const gem = isFamous || !visaJobs || js.length > 60 || refused > js.length / 2 || /recruit|staffing|personal|consult|talent|agency/i.test(name) ? 0
      : Math.round(Math.min(stated, 10) * 6 + Math.min(visaJobs, 10) * 2 + Math.min(newWeek, 8) * 2 + (js.length >= 3 ? 10 : 0) + (evidence.some((e) => e.certain) ? 10 : 0));
    out.push({
      id, name, website: board?.website ?? i?.website, about: board?.about ?? i?.about, careers: board?.url ?? js[0]!.url, evidence,
      countries: top(js.flatMap((j) => [...new Set(j.places.map((p) => p.cc))]), 30), roles: top(js.map((j) => j.role), 14) as Role[], tech: top(js.flatMap((j) => j.tech), 8),
      open: js.length, newWeek, statedJobs: stated, gem,
    });
  }
  // Known visa sponsors with no matching opening today are still worth knowing about.
  const have = new Set(out.map((c) => c.id));
  for (const [id, cs] of Map.groupBy(curated.filter((c) => c.certain), (c) => who(c.name).id)) {
    if (have.has(id)) continue;
    out.push({ id, name: cs[0]!.name, website: cs[0]!.website, careers: cs[0]!.website || cs[0]!.url, evidence: index.evidence(cs[0]!.name), countries: [...new Set(cs.map((c) => c.country))], roles: [], tech: [], open: 0, newWeek: 0, statedJobs: 0, gem: 0 });
  }
  if (new Set(out.map((c) => c.id)).size !== out.length) throw new Error("duplicate company ids");
  return out.sort((a, b) => b.open - a.open);
}
