/**
 * The permanent record of every scan, kept on the main branch: history/scans.csv holds the numbers, history/README.md shows them.
 * history/details has one file per scan with everything the dashboard shows. It copies from the daily logs, so a scan that couldn't be saved here is added by the next one. Plain Node, no packages.
 * node --experimental-strip-types scraper/history.ts <logs folder> <history folder> <folder with the recent scans' counts>
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { CONTINENTS } from "../shared/countries.ts";
import { sourceName } from "../shared/sources.ts";
import { csvObjects } from "./csv.ts";
import { cell, clean, history, table, type RunLog, type SourceLog } from "./log.ts";
import { gather, publishScans, saveDetails, type Headline } from "./scans.ts";

const HEAD = ["date", "time_utc", "run", "result", "scope", "name", "added", "removed", "total", "problem"] as const;
/** One line of scans.csv. `scope` is all, continent or site. An empty number means it wasn't recorded. */
export type Row = Record<(typeof HEAD)[number], string>;
const PLACES = [...CONTINENTS, "Remote"];
/** Scans shown site by site on the page. Older ones stay in scans.csv, so the page never gets too long for GitHub to show. */
const DETAILS = 30;

const short = (error: string) => error.replace(/, (?:usually|so our reader)[^(]*/, " ").replace(/ \((?!HTTP).*$/, "").trim();
const count = (x: number) => x.toLocaleString("en-US");
function problem(s: SourceLog): string {
  const out = s.crash ? [`Stopped early: ${s.crash}`] : s.finished ? [] : ["Stopped early"];
  for (const e of s.errors) out.push(s.due === 1 ? short(e.error) : `${short(e.error)}: ${count(e.count)} of ${count(s.due)} pages`);
  if (s.missed) out.push(`Out of time: ${count(s.missed)} pages left for later`);
  return clean(out.join("; "), 300);
}

export function rowsOf(r: RunLog): Row[] {
  const live = r.published || !!r.saved, num = (x?: number) => (x === undefined ? "" : String(x));
  const base = { date: r.at.slice(0, 10), time_utc: r.at.slice(11, 16), run: r.id ?? r.at, result: r.published ? (r.reasons.length ? "Needs a look" : "OK") : live ? "Website not updated" : "Not published" };
  // When nothing was published, the site still has the jobs it had before.
  const row = (scope: string, name: string, problem: string, before?: number, after?: number, added?: number, removed?: number): Row =>
    ({ ...base, scope, name, added: live ? num(added) : "", removed: live ? num(removed) : "", total: num(live ? after : before), problem });
  return [
    row("all", "All jobs", clean(r.reasons.map((x) => x.text).join("; "), 400), r.jobsBefore || undefined, r.jobsAfter, r.added, r.removed),
    ...(live && r.continents ? PLACES.map((k) => row("continent", k, "", undefined, r.continents![k] ?? 0)) : []),
    ...r.sources.map((s) => row("site", sourceName(s.source), problem(s), s.siteBefore, s.siteAfter, s.added, s.removed)),
    ...r.missing.map((s) => row("site", sourceName(s), "Never reported back")),
  ];
}

const quote = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
export const toCsv = (rows: Row[]) => [HEAD.join(","), ...rows.map((r) => HEAD.map((h) => quote(r[h])).join(","))].join("\n") + "\n";

/** Adds scans that are missing and refreshes ones that changed, such as a run that failed after its data was saved. */
export function combine(old: Row[], runs: RunLog[]): Row[] {
  const scans = Map.groupBy(old, (r) => r.run);
  for (const r of runs) {
    // Logs from before these numbers were recorded must not replace better ones.
    if (scans.has(r.id ?? r.at) && !r.continents) continue;
    scans.set(r.id ?? r.at, rowsOf(r));
  }
  const when = (rows: Row[]) => rows[0]!.date + rows[0]!.time_utc;
  return [...scans.values()].sort((a, b) => when(a).localeCompare(when(b))).flat();
}

const show = (s: string, sign = "") => (s === "" ? "–" : `${s === "0" ? "" : sign}${count(Number(s))}`);
export function page(rows: Row[]): string {
  const scans = [...Map.groupBy(rows, (r) => r.run).values()].reverse();
  const all = (s: Row[]) => s.find((r) => r.scope === "all")!, icon = (r: Row) => (r.result === "OK" ? "✅ OK" : `⚠️ ${r.result}`);
  const line = (s: Row[]) => { const a = all(s); return `${a.date} ${a.time_utc} UTC · ${icon(a)} · ${show(a.added, "+")} added, ${show(a.removed, "−")} removed, ${show(a.total)} in total`; };
  const sites = (s: Row[]) => table(["Site", "Added", "Removed", "Total", "Problems"], s.filter((r) => r.scope === "site").sort((a, b) => Number(b.total) - Number(a.total) || a.name.localeCompare(b.name)).map((r) => [cell(r.name), show(r.added, "+"), show(r.removed, "−"), show(r.total), cell(r.problem, 300)])) || "This scan stopped before reading any site.\n";
  return [
    "# Scan history",
    `Every scan since ${rows[0]?.date ?? "the start"}, newest first. Each scan updates this page by itself, so don't edit it by hand.`,
    "- **Added:** jobs that weren't on the site before.\n- **Removed:** jobs that closed, or that the site stopped listing.\n- **–** means the number wasn't recorded.\n- A job open on two continents counts once for each, so the continents can add up to more than the total. Remote is for jobs that name no country.",
    "[scans.csv](scans.csv) has the same numbers for every scan and every site, and opens in Excel. For one day in detail, see the [daily logs](https://github.com/Chaitanya887/job-atlas/tree/data/logs), kept for 14 days.",
    `## All scans\n\n${table(["Scan (UTC)", "Result", "Added", "Removed", "Total", ...PLACES, "What stood out"], scans.map((s) => { const a = all(s); return [`${a.date} ${a.time_utc}`, icon(a), show(a.added, "+"), show(a.removed, "−"), show(a.total), ...PLACES.map((k) => show(s.find((r) => r.scope === "continent" && r.name === k)?.total ?? "")), cell(a.problem, 200)]; }))}`,
    `## Site by site\n\nThe last ${DETAILS} scans. Open one to see its sites.\n\n${scans.slice(0, DETAILS).map((s, i) => `<details${i ? "" : " open"}><summary>${line(s)}</summary>\n\n${sites(s)}\n</details>`).join("\n\n")}`,
  ].join("\n\n") + "\n";
}

const saved = (dir: string) => { const file = join(dir, "scans.csv"); return existsSync(file) ? (csvObjects(readFileSync(file, "utf8")) as Row[]) : []; };

export function update(logs: string, dir: string, counts: string) {
  const file = join(dir, "scans.csv"), old = saved(dir), runs = history(logs);
  const rows = combine(old, runs);
  if (rows.length < old.length * 0.9) throw new Error("the new history would be much shorter than the old one, so nothing was written");
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, toCsv(rows));
  writeFileSync(join(dir, "README.md"), page(rows));
  const written = saveDetails(join(dir, "details"), gather(join(dir, "details"), runs, counts));
  console.log(`history: ${new Set(rows.map((r) => r.run)).size} scans, ${rows.length} lines, ${written} detail files written`);
}

/** The dashboard's data: the saved history with the newest logs on top, so a scan shows up at once. */
export function publishHistory(logs: string, dir: string, counts: string, out: string) {
  const runs = history(logs), num = (s: string) => (s === "" ? undefined : Number(s));
  const older = combine(saved(dir), runs).filter((r) => r.scope === "all").map((r): Headline => ({ id: r.run, at: `${r.date}T${r.time_utc}:00.000Z`, published: r.result === "OK" || r.result === "Needs a look", jobsAfter: Number(r.total), added: num(r.added), removed: num(r.removed) }));
  return publishScans(out, gather(join(dir, "details"), runs, counts), older);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) update(process.argv[2] ?? "state/logs", process.argv[3] ?? "history", process.argv[4] ?? "state/scans");
