/** Step 2: scan every due board of one hiring system. npm run scan -- --ats lever [--shard 0/2] [--limit 25] [--minutes 300] [--all] */
import { parseArgs } from "node:util";
import type { Board, Job, RawJob } from "../shared/types.ts";
import { boardKey } from "../shared/types.ts";
import { ADAPTERS, FEEDS, valid } from "./adapters/index.ts";
import { classifyLocations } from "./classify/location.ts";
import { classifyRole, classifySeniority, classifyTech } from "./classify/role.ts";
import { classifyLanguage } from "./classify/language.ts";
import { describeCompany, findWebsite, nameFromText } from "./classify/company.ts";
import { htmlToText } from "./classify/text.ts";
import { CLASSIFIER, classifyVisa } from "./classify/visa.ts";
import { pool } from "./http.ts";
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
  if (a.all || b.relevant || FEEDS.has(b.ats)) return true;
  if ((b.fails ?? 0) >= 3) return hash(boardKey(b)) % 28 === day % 28;
  return !b.lastOk || hash(boardKey(b)) % 7 === day % 7;
};
const mine = store.boards().filter((b) => b.ats === ats && hash(boardKey(b)) % shards === shard);
let boards = mine.filter(due).sort((x, y) => Number(!!y.relevant) - Number(!!x.relevant) || (a.sample ? hash(x.slug) - hash(y.slug) : 0));
if (a.limit) boards = boards.slice(0, Number(a.limit));

const known = new Map(store.jobs().filter((j) => j.board.startsWith(ats + ":")).map((j) => [j.id, j]));
const results: ShardResult[] = [];

async function scan(b: Board) {
  const key = boardKey(b);
  try {
    const raw = valid(await adapter!.list(b));
    const picked = raw.flatMap((r) => {
      const role = classifyRole(r.title);
      const places = role ? classifyLocations(r.locations) : [];
      return role && places.length ? [{ r, role, places }] : [];
    });
    if (picked.length && adapter!.bulk && picked.some((p) => p.r.description === undefined)) {
      const text = await adapter!.bulk(b).catch(() => new Map<string, string>());
      for (const p of picked) p.r.description = text.get(p.r.id);
    }
    // A board is one company, even when ads name different subsidiaries.
    const slugName = prettySlug(b.slug);
    const boardName = clean(b.name) || clean(mode(raw)) || nameFromText(b.slug, picked.slice(0, 5).map((p) => htmlToText(p.r.description ?? "")).join("\n")) || slugName;
    const jobs: Job[] = [];
    const about: NonNullable<ShardResult["about"]> = {};
    for (const { r, role, places } of picked) {
      const id = `${key}:${r.id}`, old = known.get(id), current = old?.read && old.v === CLASSIFIER;
      if (r.description === undefined && adapter!.detail && !current && Date.now() < deadline) r.description = await adapter!.detail(b, r).catch(() => undefined);
      const text = r.description === undefined ? undefined : htmlToText(r.description);
      const company = (FEEDS.has(ats) && clean(r.companyName)) || boardName;
      if (text && !(company in about)) about[company] = { about: describeCompany(company, text), website: findWebsite(company, r.description!) };
      const reuse = text === undefined && old?.read;
      const ad = reuse ? old.ad ?? { s: "unknown" as const } : classifyVisa(text ?? "");
      jobs.push({
        id, title: r.title.replace(/\s+/g, " ").trim(), board: key, company, places, role, seniority: classifySeniority(r.title), remote: !!r.remote,
        posted: r.posted ?? old?.posted, firstSeen: old?.firstSeen ?? today, lastSeen: today, url: r.url, visa: ad, ad, lang: text !== undefined ? classifyLanguage(r.title, text) : old?.lang ?? { s: "unknown" }, v: text !== undefined ? CLASSIFIER : old?.v,
        tech: reuse ? old.tech : classifyTech(r.title + "\n" + (text ?? "")), read: reuse || text !== undefined,
      });
    }
    results.push({ key, ok: true, total: raw.length, jobs, name: FEEDS.has(ats) || boardName === slugName ? undefined : boardName, about });
  } catch (e) {
    results.push({ key, ok: false, error: String(e).slice(0, 160), total: 0, jobs: [] });
  }
}
const clean = (s?: string) => s?.replace(/\s+/g, " ").trim() || undefined;
const prettySlug = (s: string) => decodeURIComponent(s.split("|")[0]!).replace(/[-_]+/g, " ").replace(/(^|\s)\p{Ll}/gu, (m) => m.toUpperCase());
const mode = (raw: RawJob[]) => [...Map.groupBy(raw.filter((r) => r.companyName), (r) => r.companyName!)].sort((x, y) => y[1].length - x[1].length)[0]?.[0];

console.log(`${ats} ${a.shard}: ${boards.length} of ${mine.length} boards due`);
let done = 0;
const save = () => store.saveShard(`${ats}-${shard}`, { ats, results });
const saver = setInterval(save, 60_000);
await pool(boards, CONNECTIONS, async (b) => {
  if (Date.now() > deadline) return; // unscanned boards simply stay due tomorrow
  await scan(b);
  if (++done % 250 === 0) { save(); console.log(`${ats} ${done}/${boards.length} jobs=${results.reduce((n, r) => n + r.jobs.length, 0)} failed=${results.filter((r) => !r.ok).length} ${((Date.now() - start) / 60000).toFixed(1)}min`); }
});
clearInterval(saver);
save();
const failed = results.filter((r) => !r.ok);
console.log(`${ats} done: ${results.length} boards, ${failed.length} failed, ${results.reduce((n, r) => n + r.jobs.length, 0)} matching of ${results.reduce((n, r) => n + r.total, 0)} jobs, ${((Date.now() - start) / 60000).toFixed(1)}min`);
const why = Map.groupBy(failed, (f) => f.error!.replace(/https?:\S+/, "").slice(0, 60));
for (const [k, v] of [...why].sort((x, y) => y[1].length - x[1].length).slice(0, 4)) console.log(`  ${v.length}x ${k}`);
