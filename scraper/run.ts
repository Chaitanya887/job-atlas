/** Step 2: scan every due board of one hiring system. npm run scan -- --ats lever [--shard 0/2] [--limit 25] [--minutes 300] [--all] */
import { parseArgs } from "node:util";
import type { Board, Job, RawJob } from "../shared/types.ts";
import { REMOTE_CODE } from "../shared/countries.ts";
import { boardKey } from "../shared/types.ts";
import { ADAPTERS, FEEDS, valid } from "./adapters/index.ts";
import { classifyLocations } from "./classify/location.ts";
import { classifyExperience } from "./classify/experience.ts";
import { classifyRemote } from "./classify/remote.ts";
import { classifyRole, classifySeniority, classifyTech } from "./classify/role.ts";
import { classifyLanguage } from "./classify/language.ts";
import { describeCompany, findWebsite, nameFromText } from "./classify/company.ts";
import { htmlToText } from "./classify/text.ts";
import { CLASSIFIER, classifyVisa } from "./classify/visa.ts";
import { pool } from "./http.ts";
import { clean as safe, groupErrors } from "./log.ts";
import { discover } from "./sources/seeds.ts";
import { store, type ShardResult } from "./store.ts";

const { values: a } = parseArgs({ options: { ats: { type: "string" }, shard: { type: "string", default: "0/1" }, limit: { type: "string" }, minutes: { type: "string", default: "300" }, all: { type: "boolean" }, sample: { type: "boolean" } } });
const ats = a.ats!;
const adapter = ADAPTERS[ats];
if (!adapter) throw new Error(`unknown --ats ${ats}. One of: ${Object.keys(ADAPTERS).join(", ")}`);
const [shard = 0, shards = 1] = a.shard!.split("/").map(Number);
// Workday and Amazon limit hard, so they get one connection.
const CONNECTIONS = ats === "workday" || ats === "amazon" ? 1 : 4;
const start = Date.now(), deadline = start + Number(a.minutes) * 60_000;
const today = new Date().toISOString().slice(0, 10);
const day = Math.floor(start / 864e5);
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** Boards with matching jobs daily, never-checked ones now, quiet ones weekly, dead ones monthly. */
const due = (b: Board) => {
  if (a.all || FEEDS.has(b.ats)) return true;
  // A board that had jobs gets longer to recover from an outage.
  if ((b.fails ?? 0) >= (b.relevant ? 10 : 3)) return hash(boardKey(b)) % 28 === day % 28;
  return b.relevant || !b.lastOk || hash(boardKey(b)) % 7 === day % 7;
};
const mine = store.boards().filter((b) => b.ats === ats && hash(boardKey(b)) % shards === shard);
let boards = mine.filter(due).sort((x, y) => Number(!!y.relevant) - Number(!!x.relevant) || (a.sample ? hash(x.slug) - hash(y.slug) : 0));
if (a.limit) boards = boards.slice(0, Number(a.limit));

const known = new Map(store.jobs().filter((j) => j.board.startsWith(ats + ":")).map((j) => [j.id, j]));
const results: ShardResult[] = [];
let texts = 0, textsFailed = 0;

async function scan(b: Board) {
  const key = boardKey(b);
  try {
    const raw = valid(await adapter!.list(b));
    const picked = raw.flatMap((r) => {
      const role = classifyRole(r.title);
      const places = role ? classifyLocations(r.locations, r.remote) : [];
      return role && places.length ? [{ r, role, places }] : [];
    });
    if (picked.length && adapter!.bulk && picked.some((p) => p.r.description === undefined)) {
      texts++;
      const text = await adapter!.bulk(b).catch(() => { textsFailed++; return new Map<string, string>(); });
      for (const p of picked) p.r.description = text.get(p.r.id);
    }
    // A board is one company, even when ads name different subsidiaries.
    const slugName = prettySlug(b.slug);
    const boardName = clean(b.name) || clean(mode(raw)) || nameFromText(b.slug, picked.slice(0, 5).map((p) => htmlToText(p.r.description ?? "")).join("\n")) || slugName;
    const jobs: Job[] = [];
    const found = new Map<string, NonNullable<ShardResult["found"]>[number]>();
    const about: NonNullable<ShardResult["about"]> = {};
    for (const { r, role, places } of picked) {
      const id = `${key}:${r.id}`, old = known.get(id), current = old?.read && old.v === CLASSIFIER;
      if (r.description === undefined && adapter!.detail && !current && Date.now() < deadline) { texts++; r.description = await adapter!.detail(b, r).catch(() => { textsFailed++; return undefined; }); }
      const text = r.description === undefined ? undefined : htmlToText(r.description);
      const company = (FEEDS.has(ats) && clean(r.companyName)) || boardName;
      if (text && !(company in about)) about[company] = { about: describeCompany(company, text), website: site(r.website) ?? findWebsite(company, r.description!) };
      if (FEEDS.has(ats)) for (const s of discover(`${r.apply ?? ""} ${r.website ?? ""} ${r.description ?? ""}`, company).slice(0, 2)) found.set(`${s.ats}:${s.slug}`, s);
      const reuse = text === undefined && old?.read;
      const ad = r.visa ?? (reuse ? old.ad ?? { s: "unknown" as const } : classifyVisa(text ?? ""));
      const remote = !!r.remote || places.some((p) => p.cc === REMOTE_CODE);
      const exp = text !== undefined ? classifyExperience(text) : old?.exp;
      jobs.push({
        id, title: r.title.replace(/\s+/g, " ").trim(), board: key, company, places, role, seniority: classifySeniority(r.title), remote,
        ...(remote && { rem: reuse && old.rem ? old.rem : classifyRemote(r.locations.map((l) => l.text).join("; "), places, text ?? "") }), ...(exp && { exp }),
        posted: r.posted ?? old?.posted, firstSeen: old?.firstSeen ?? today, lastSeen: today, url: r.url, visa: ad, ad, lang: text !== undefined ? classifyLanguage(r.title, text) : old?.lang ?? { s: "unknown" }, v: text !== undefined ? CLASSIFIER : old?.v,
        tech: reuse ? old.tech : classifyTech(r.title + "\n" + (text ?? "")), read: reuse || text !== undefined,
      });
    }
    results.push({ key, ok: true, total: raw.length, jobs, name: FEEDS.has(ats) || boardName === slugName ? undefined : boardName, about, ...(found.size && { found: [...found.values()] }) });
  } catch (e) {
    results.push({ key, ok: false, error: safe(`${e} ${(e as { cause?: { code?: string } })?.cause?.code ?? ""}`), total: 0, jobs: [] });
  }
}
/** The company's own home page, or nothing when the link goes elsewhere. */
const site = (u?: string) => { try { const h = new URL(u!); return /linkedin|notion|google|github|ycombinator|twitter|x\.com$/.test(h.hostname) ? undefined : `https://${h.hostname.replace(/^www\./, "")}`; } catch { return undefined; } };
const clean = (s?: string) => s?.replace(/\s+/g, " ").trim() || undefined;
const prettySlug = (s: string) => decodeURIComponent(s.split("|")[0]!).replace(/[-_]+/g, " ").replace(/(^|\s)\p{Ll}/gu, (m) => m.toUpperCase());
const mode = (raw: RawJob[]) => [...Map.groupBy(raw.filter((r) => r.companyName), (r) => r.companyName!)].sort((x, y) => y[1].length - x[1].length)[0]?.[0];

console.log(`${ats} ${a.shard}: ${boards.length} of ${mine.length} boards due`);
let done = 0;
const withJobs = boards.filter((b) => b.relevant).map(boardKey);
// Saved with the results, so the day's log can say how far this source got, also when it crashes.
const save = (finished = false, crash?: string) => {
  const read = new Set(results.map((r) => r.key));
  store.saveShard(`${ats}-${shard}`, { ats, results, stats: { due: boards.length, withJobs: withJobs.length, withJobsMissed: withJobs.filter((k) => !read.has(k)).length, minutes: (Date.now() - start) / 60_000, full: !!a.all, finished, texts, textsFailed, ...(crash && { crash }) } });
};
process.on("uncaughtExceptionMonitor", (e) => save(false, safe(e)));
save();
const saver = setInterval(() => save(), 60_000);
await pool(boards, CONNECTIONS, async (b) => {
  if (Date.now() > deadline) return; // unscanned boards simply stay due tomorrow
  await scan(b);
  if (++done % 250 === 0) { save(); console.log(`${ats} ${done}/${boards.length} jobs=${results.reduce((n, r) => n + r.jobs.length, 0)} failed=${results.filter((r) => !r.ok).length} ${((Date.now() - start) / 60000).toFixed(1)}min`); }
});
clearInterval(saver);
save(true);
const failed = results.filter((r) => !r.ok);
console.log(`${ats} done: ${results.length} boards, ${failed.length} failed, ${results.reduce((n, r) => n + r.jobs.length, 0)} matching of ${results.reduce((n, r) => n + r.total, 0)} jobs, ${((Date.now() - start) / 60000).toFixed(1)}min`);
for (const g of groupErrors(failed)) console.log(`  ${g.count}x ${g.error}, e.g. ${g.examples.join(", ")}`);
