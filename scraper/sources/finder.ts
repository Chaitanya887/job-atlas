/** Company finder: visits tech companies' own websites and notes the hiring board each one uses. Countries with the fewest jobs go first. */
import { COUNTRIES } from "../../shared/countries.ts";
import { getJson, pool } from "../http.ts";
import type { FinderState } from "../store.ts";
import { FEEDS } from "../adapters/index.ts";
import { prettySlug } from "../classify/text.ts";
import type { Board } from "../../shared/types.ts";
import { discover } from "./seeds.ts";

type Entry = FinderState["companies"][number];
const UA = "job-atlas/1.0 (+public job-board reader)";
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };

/**
 * Tech companies with a website, from Wikidata (CC0), in one question that takes about 20 seconds.
 * Without the hint Wikidata starts from the countries, which takes a minute or more for each one.
 */
export async function wikidata(): Promise<Entry[]> {
  const industries = "wd:Q880371 wd:Q11661 wd:Q638608 wd:Q173143 wd:Q628349 wd:Q7397 wd:Q11650 wd:Q386275 wd:Q21157865 wd:Q9135";
  const q = `SELECT DISTINCT ?l ?w ?cc WHERE { hint:Query hint:optimizer "None" . VALUES ?i { ${industries} } ?c wdt:P452 ?i . ?c wdt:P856 ?w . ?c wdt:P17 ?k . ?k wdt:P297 ?cc . FILTER NOT EXISTS { ?c wdt:P576 ?d } ?c rdfs:label ?l . FILTER(LANG(?l) = "en") }`;
  const rows = (await getJson("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(q), { timeout: 65_000 }, 2)).results?.bindings;
  if (!Array.isArray(rows) || rows.length < 1000) throw new Error(`Wikidata: unexpected response, ${rows?.length ?? 0} companies`);
  // A company in several countries counts for the first one listed in countries.ts, where the US is last.
  const order = new Map(COUNTRIES.map((c, i) => [c.code, i]));
  return rows.filter((b) => order.has(b.cc.value)).sort((x, y) => order.get(x.cc.value)! - order.get(y.cc.value)!).map((b) => ({ name: b.l.value, website: b.w.value, country: b.cc.value, from: "Wikidata" }));
}

/** Y Combinator companies that say they are hiring, from the public yc-oss list. Their own sites are read, never YC's. */
export async function yc(): Promise<Entry[]> {
  const list = await getJson("https://yc-oss.github.io/api/companies/hiring.json");
  if (!Array.isArray(list) || list.length < 100) throw new Error("YC list: unexpected response");
  const byName = COUNTRIES.map((c) => [c.name, c.code] as const);
  return list.filter((c) => c.website).map((c) => ({ name: c.name, website: c.website, country: byName.find(([n]) => String(c.all_locations ?? "").includes(n))?.[1] ?? "US", from: "YC" }));
}

/** The rules for every robot, plus any named for us. A site without the file has no rules. */
export function allowed(robots: string, path: string): boolean {
  let mine = false, inRules = false;
  const rules: [boolean, string][] = [];
  for (const raw of robots.split(/\r?\n/)) {
    const m = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*)/i.exec(raw);
    if (!m) continue;
    const key = m[1]!.toLowerCase(), v = m[2]!.trim();
    if (key === "user-agent") { if (inRules) { mine = false; inRules = false; } if (v === "*" || /job-atlas/i.test(v)) mine = true; }
    else { inRules = true; if (mine && v) rules.push([key === "allow", v]); }
  }
  const hit = rules.filter(([, r]) => new RegExp("^" + r.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")).test(path)).sort((a, b) => b[1].length - a[1].length || Number(b[0]) - Number(a[0]))[0];
  return hit ? hit[0] : true;
}

/** Text of a page, or nothing when there isn't one. A site that is down throws, so it is neither read without its rules nor written off. */
async function page(url: string, any = false): Promise<string> {
  const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(12_000) });
  if (r.status >= 500 || r.status === 429) { await r.body?.cancel(); throw new Error(`HTTP ${r.status}`); }
  if (!r.ok || (!any && !/html|plain/.test(r.headers.get("content-type") ?? ""))) { await r.body?.cancel(); return ""; }
  return (await r.text()).slice(0, 2_000_000) + ` ${r.url} `; // the final address may itself be a hiring board
}
const CAREERS = /href=["']([^"'#]*(?:career|jobs?\b|join-?us|work-with-us|karriere|vacanc|hiring|emploi|carrier)[^"']*)["']/gi;

/** At most three pages per company: home, then up to two careers links on it. */
export async function visit(c: Entry) {
  const home = new URL(c.website), robots = await page(new URL("/robots.txt", home).href, true);
  if (!allowed(robots, home.pathname)) return [];
  const html = await page(home.href);
  let seeds = discover(html, c.name);
  if (!seeds.length) {
    const links = [...new Set([...html.matchAll(CAREERS)].flatMap((m) => { try { const u = new URL(m[1]!, home); return host(u.href).endsWith(host(home.href)) && allowed(robots, u.pathname) ? [u.href] : []; } catch { return []; } }))].slice(0, 2);
    for (const l of links) { seeds = discover(await page(l).catch(() => ""), c.name); if (seeds.length) break; }
  }
  const uniq = [...new Map(seeds.map((s) => [`${s.ats}:${s.slug}`.toLowerCase(), s])).values()];
  return uniq.length <= 2 ? uniq : []; // a page linking many boards is a directory, not one company
}

/** Boards that stopped loading: the company may have moved to another hiring system, so its own site is asked. Without a known website the board's name is tried as one. */
export function movedBoards(boards: Board[]): Entry[] {
  return boards.filter((b) => (b.fails ?? 0) >= 2 && !FEEDS.has(b.ats) && (b.website || /^[a-z0-9-]{3,40}$/i.test(b.slug)))
    .sort((a, b) => Number(!!b.website) - Number(!!a.website) || Number(!!b.lastOk) - Number(!!a.lastOk) || Number(!!b.name) - Number(!!a.name))
    .map((b) => ({ name: b.name || prettySlug(b.slug), website: b.website ?? `https://${b.slug.toLowerCase().replaceAll("-", "")}.com`, country: "US", from: "moved" }));
}

const DAY = 864e5, AGAIN = 90, SOON = 7, MOVED = 30;
const dayAgo = (n: number) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);
export async function findBoards(state: FinderState, more: Entry[], jobsIn: Record<string, number>, limit: number, minutes = 8, moved: Entry[] = []) {
  const today = new Date().toISOString().slice(0, 10), end = Date.now() + minutes * 60_000;
  // The lists only keep covered countries, so a new country needs a new reading.
  if (!state.listed || state.countries !== COUNTRIES.length || Date.now() - +new Date(state.listed) > 14 * DAY) {
    const lists = await Promise.allSettled([wikidata(), yc()]);
    const ok = lists.flatMap((l) => (l.status === "fulfilled" ? l.value : []));
    lists.forEach((l) => l.status === "rejected" && console.warn("finder list failed:", String(l.reason)));
    // A list that failed keeps its previous entries.
    const failed = ["Wikidata", "YC"].filter((_, i) => lists[i]!.status === "rejected");
    if (ok.length) { state.companies = [...ok, ...state.companies.filter((c) => failed.includes(c.from))]; if (lists.every((l) => l.status === "fulfilled")) { state.listed = today; state.countries = COUNTRIES.length; } }
  }
  for (const [h, d] of Object.entries(state.checked)) if (Date.now() - +new Date(d) > AGAIN * DAY) delete state.checked[h];
  const seen = new Set<string>();
  // A third of the visits on top, for companies whose board stopped working. Their site may have been visited while it still worked.
  const gone = moved.filter((c) => { const h = host(c.website), last = state.checked[h]; if (!h || seen.has(h) || (last && last > dayAgo(MOVED))) return false; seen.add(h); return true; }).slice(0, Math.ceil(limit / 3));
  seen.clear(); for (const c of gone) seen.add(host(c.website));
  const waiting = [...more, ...state.companies].filter((c) => { const h = host(c.website); if (!h || seen.has(h) || state.checked[h]) return false; seen.add(h); return true; });
  const thin = waiting.filter((c) => c.country !== "US").sort((a, b) => (jobsIn[a.country] ?? 0) - (jobsIn[b.country] ?? 0));
  const us = waiting.filter((c) => c.country === "US");
  const share = Math.min(us.length, Math.max(Math.floor(limit / 4), limit - thin.length));
  const todo = [...gone, ...thin.slice(0, limit - share), ...us.slice(0, share)];
  const boards: Awaited<ReturnType<typeof visit>> = [];
  let visited = 0, failed = 0;
  await pool(todo, 10, async (c) => {
    if (Date.now() > end) return;
    const h = host(c.website);
    state.checked[h] = today; visited++;
    // A site that didn't load is asked again in a week. Asking daily would let dead sites use up every run.
    try { boards.push(...(await visit(c))); } catch { failed++; state.checked[h] = dayAgo(AGAIN - SOON); }
  });
  console.log(`finder: ${visited} sites visited (${failed} didn't load), ${boards.length} boards seen, ${gone.length} of them for boards that stopped working, ${Math.max(0, waiting.length + gone.length - visited)} still to visit`);
  return { state, boards };
}
