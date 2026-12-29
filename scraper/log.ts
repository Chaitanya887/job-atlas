/**
 * The scan log: one file per day saying whether the scan went well and, if not, where it went wrong.
 * Plain Node, no packages, so it can also run when installing packages is what failed.
 */
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { countryName } from "../shared/countries.ts";
import { sourceName } from "../shared/sources.ts";

/* ---------- when to raise a flag ---------- */
export const LIMITS = {
  /** share of all jobs lost, against the last run or the usual number */
  totalDrop: 0.15,
  /** a country or source must lose this share and at least this many jobs, so small ones don't raise flags */
  partDrop: 0.3, partMin: 30,
  /** share of boards that didn't load: always worth a look above `dead`; otherwise when well above usual */
  dead: 0.9, failRate: 0.3, failRise: 0.15, failNoHistory: 0.6, failMinBoards: 20,
  /** share of the boards with jobs that the time limit cut off */
  cutOff: 0.05,
  /** a source with this many jobs on the site should find at least one */
  hadJobs: 10,
  /** share of ad descriptions that couldn't be opened, out of at least `textsMin` */
  texts: 0.5, textsMin: 20,
};
const KEEP_DAYS = 14, KEEP_RUNS = 10, HISTORY = 7;

/* ---------- facts ---------- */
export interface Step { name: string; ok: boolean; seconds: number; result?: string; error?: string }
export interface PrepareReport { at: string; steps: Step[]; boardsBefore: number; boardsAfter: number; finder?: { visited: number; found: number }; fatal?: string }
/** What run.ts knows about one source, kept beside its results. */
export interface ScanStats { due: number; withJobs: number; withJobsMissed: number; minutes: number; full: boolean; finished: boolean; crash?: string; /** descriptions that needed their own download, and how many of those failed */ texts: number; textsFailed: number }
export interface SourceLog { source: string; due: number; read: number; failed: number; missed: number; withJobs: number; withJobsMissed: number; found: number; siteBefore: number; siteAfter: number; /** jobs that were not on the site before, and jobs that left it */ added?: number; removed?: number; minutes: number; finished: boolean; crash?: string; texts?: number; textsFailed?: number; errors: { error: string; count: number; examples: string[] }[] }
export interface Reason { key: string; text: string; since?: string }
export interface RunLog {
  at: string; id?: string; url?: string; full: boolean; published: boolean; /** why nothing was published */ stopped?: string; /** the data was stored, only the website is behind */ saved?: boolean;
  jobsBefore: number; jobsAfter: number; added?: number; removed?: number; /** a job open in several countries counts once per continent */ continents?: Record<string, number>; companies: number; countriesBefore: Record<string, number>; countries: Record<string, number>;
  sources: SourceLog[]; missing: string[]; /** result files that could not be read */ damaged?: string[]; prepare?: PrepareReport; boardsAdded: number; reasons: Reason[]; notes: string[];
}
type Facts = Omit<RunLog, "reasons" | "notes">;

/* ---------- making text safe for a public file ---------- */
export function clean(s: unknown, max = 160): string {
  const t = String(s).replace(/\s+/g, " ")
    .replace(/(https?:\/\/)[^\s/@]+@/g, "$1").replace(/(https?:\/\/[^\s?#"')]+)[?#][^\s"')]*/g, "$1")
    .replace(/\b(?:gh[a-z]_|github_pat_)\w+/g, "(hidden)").replace(/\b(authorization|bearer|basic|token|api[-_]?key|password|secret)\b(\s*[:=]\s*|\s+)(?:(?:bearer|basic)\s+)?[\w.~+/=-]{8,}/gi, "$1 (hidden)")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "(email)")
    .replace(/(?:file:\/\/\/?)?\b[A-Za-z]:[\\/](?![\\/])[^\s"')]+/g, "(path)").replace(/(^|[\s"'(])(?:file:\/\/)?\/(?:home|Users|root|tmp|var|opt|mnt)\/[^\s"')]+/g, "$1(path)").trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}
export const cell = (s: unknown, max?: number) => clean(s, max).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\\/g, "\\\\").replace(/([|`*_[\]])/g, "\\$1");

/** An error in words, with the original beside it. */
export function plain(error: string): string {
  const http = Number(/HTTP (\d{3})/.exec(error)?.[1]);
  if (http === 404 || http === 410) return `Page not found, usually a closed or moved board (HTTP ${http})`;
  if (http === 401 || http === 403) return `The site refused us (HTTP ${http})`;
  if (http === 429) return "The site asked us to slow down (HTTP 429)";
  if (http >= 500) return `The site itself had a fault (HTTP ${http})`;
  if (http) return `Unexpected answer from the site (HTTP ${http})`;
  if (/timeout|aborted/i.test(error)) return "The site took too long to answer";
  if (/ENOTFOUND|EAI_AGAIN/.test(error)) return "The web address no longer exists or couldn't be looked up";
  if (/fetch failed|ECONN|socket|certificate|CERT_/i.test(error)) return `Couldn't connect to the site${/\b(E[A-Z]{4,}|[A-Z_]*CERT[A-Z_]*)\b/.test(error) ? ` (${/\b(E[A-Z]{4,}|[A-Z_]*CERT[A-Z_]*)\b/.exec(error)![1]})` : ""}`;
  if (/redirected to a web page/.test(error)) return "The account is closed or its page is private";
  if (/unexpected response|SyntaxError|not valid JSON|ZodError/i.test(error)) return `The answer had a new format, so our reader may need an update (${clean(error.replace(/^Error: /, ""), 70)})`;
  return clean(error, 110);
}
export function groupErrors(failed: { key: string; error?: string }[]) {
  return [...Map.groupBy(failed, (f) => plain(f.error ?? "unknown error"))].sort((a, b) => b[1].length - a[1].length).slice(0, 5)
    .map(([error, v]) => ({ error, count: v.length, examples: v.slice(0, 3).map((x) => clean(x.key.slice(x.key.indexOf(":") + 1), 60)) }));
}

/* ---------- the verdict ---------- */
const n = (x: number) => x.toLocaleString("en-GB");
const pct = (x: number) => `${Math.round(x * 100)}%`;
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)]! : 0; };
const rate = (s: SourceLog) => (s.read ? s.failed / s.read : 0);

/** `history` holds earlier runs, oldest first. */
export function judge(f: Facts, history: RunLog[] = []): { reasons: Reason[]; notes: string[] } {
  const reasons: Reason[] = [], notes: string[] = [], L = LIMITS;
  const good = history.filter((r) => r.published || r.saved).slice(-HISTORY);
  const usual = (get: (r: RunLog) => number | undefined) => { const v = good.map(get).filter((x) => x !== undefined); return v.length >= 3 ? median(v) : 0; };
  const add = (key: string, text: string) => reasons.push({ key, text });

  if (f.stopped) add("stopped", f.saved ? `The new data was saved, but the website wasn't updated: ${f.stopped}` : `Nothing new was published: ${f.stopped}`);
  if (f.prepare?.fatal && !f.stopped) add("prepare", `The first step stopped early: ${f.prepare.fatal}`);

  const drop = (before: number, usually: number, after: number, share: number, min: number): string => {
    const lost = (was: number) => was - after >= min && was - after >= was * share;
    return lost(before) ? `fell from ${n(before)} to ${n(after)} since the last run` : lost(usually) ? `are at ${n(after)}, but usually about ${n(usually)}` : "";
  };
  if (!f.stopped || f.saved) {
    const total = drop(f.jobsBefore, usual((r) => r.jobsAfter), f.jobsAfter, L.totalDrop, 100);
    if (total) add("total", `All jobs ${total}`);
    for (const cc of new Set([...Object.keys(f.countriesBefore), ...Object.keys(f.countries)])) {
      const d = drop(f.countriesBefore[cc] ?? 0, usual((r) => r.countries[cc]), f.countries[cc] ?? 0, L.partDrop, L.partMin);
      if (d) add(`country:${cc}`, `${countryName(cc)}: jobs ${d}`);
    }
  }

  if (f.missing.length > 3) add("missing", `${n(f.missing.length)} sources sent no results at all, so their parts of the scan probably crashed: ${f.missing.map(sourceName).join(", ")}`);
  else for (const m of f.missing) add(`source:${m}`, `${sourceName(m)} sent no results at all, so its part of the scan probably crashed`);
  for (const d of f.damaged ?? []) add(`source:${d.replace(/-\d+$/, "")}`, `${sourceName(d.replace(/-\d+$/, ""))}: its results file was damaged, so it was left out`);
  for (const s of f.sources) {
    const name = sourceName(s.source), key = `source:${s.source}`, r = rate(s);
    const same = good.filter((x) => x.full === f.full).flatMap((x) => x.sources.filter((y) => y.source === s.source && y.read)).map(rate);
    const top = s.errors[0] ? `. Main cause: ${s.errors[0].error}` : "";
    if (!s.finished) add(key, `${name} stopped before it was done${s.crash ? `: ${s.crash}` : ""}. What it had read by then was used`);
    else if (s.read && r >= L.dead && (s.read >= 5 || s.siteBefore > 0 || s.read === s.due)) add(key, `${name}: ${s.read === 1 ? "it" : `${n(s.failed)} of ${n(s.read)} boards`} didn't load${top}`);
    else if (s.read >= L.failMinBoards && r >= L.failRate && (same.length ? r >= median(same) + L.failRise : !f.full && r >= L.failNoHistory)) add(key, `${name}: ${pct(r)} of boards didn't load${same.length ? `, usually ${pct(median(same))}` : ""}${top}`);
    else if (s.read && !s.found && s.siteBefore >= L.hadJobs) add(key, `${name} loaded but had no matching jobs, though ${n(s.siteBefore)} were on the site before`);
    else { const d = drop(s.siteBefore, usual((x) => x.sources.find((y) => y.source === s.source)?.siteAfter), s.siteAfter, L.partDrop, L.partMin); if (d) add(key, `${name}: jobs ${d}`); }
    if (s.texts && s.textsFailed) {
      const text = `${name}: ${n(s.textsFailed)} of ${n(s.texts)} job descriptions couldn't be opened, so those jobs show less detail`;
      if (s.texts >= L.textsMin && s.textsFailed / s.texts >= L.texts) add(`texts:${s.source}`, text); else notes.push(`${text}.`);
    }
    if (s.missed && s.finished) {
      const text = `${name} ran out of time with ${n(s.missed)} of ${n(s.due)} boards unread`;
      if (!f.full && s.withJobs && s.withJobsMissed / s.withJobs >= L.cutOff) add(`time:${s.source}`, `${text}, including ${n(s.withJobsMissed)} that had jobs last time`);
      else notes.push(`${text}. They stay in line for later runs${f.full ? ", which is normal for a full scan" : ""}.`);
    }
  }

  for (const s of f.prepare?.steps ?? []) if (!s.ok) {
    const text = `${s.name} couldn't be refreshed${s.result ? `, ${s.result}` : ""}. Cause: ${plain(s.error ?? "unknown")}`;
    // TokyoDev refuses GitHub's servers for good. Its list only gives hints, so that is not worth a flag every day.
    if (s.name === "TokyoDev" && /HTTP 403/.test(s.error ?? "")) notes.push(text); else add(`step:${s.name}`, text);
  }
  const w = f.prepare?.finder;
  if (w && w.visited >= 50 && !w.found) add("finder", `The company finder visited ${n(w.visited)} websites and found no hiring boards at all`);
  if (f.full) notes.push("This was a full scan: every board was due, including long-dead ones, so more failures than usual are normal.");

  // How long each problem has been going on.
  for (const r of reasons) for (let i = history.length - 1; i >= 0 && history[i]!.reasons.some((x) => x.key === r.key); i--) r.since = history[i]!.at.slice(0, 10);
  return { reasons, notes };
}

/* ---------- writing it down ---------- */
export const table = (head: string[], rows: (string | number)[][]) => (rows.length ? `| ${head.join(" | ")} |\n|${head.map((_, i) => (rows.every((r) => /^(?:[+−]?[\d.,]+|–)$/.test(String(r[i]))) ? " ---: |" : " --- |")).join("")}\n${rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}\n` : "");
export const change = (d: number) => (d > 0 ? `+${n(d)}` : d < 0 ? `−${n(-d)}` : "0");
const verdict = (r: RunLog) => (r.reasons.length ? "⚠️ Needs a look" : "✅ OK");

export function render(r: RunLog): string {
  const out = [`## ${verdict(r)} · ${r.at.slice(11, 16)} UTC${r.full ? " · full scan" : ""}`];
  if (r.url) out.push(`[Complete technical log of this run](${r.url}) (GitHub keeps it for about 90 days)`);
  out.push(r.reasons.length ? r.reasons.map((x) => `- ${cell(x.text, 400)}${x.since ? ` **(since ${x.since})**` : ""}`).join("\n") : "Nothing unusual.");
  if (r.notes.length) out.push("For information:\n\n" + r.notes.map((x) => `- ${cell(x, 300)}`).join("\n"));
  if (r.sources.length || r.jobsAfter) {
    out.push(`### Totals\n\n${table(["", "Before", r.published || r.saved ? "Now" : "Would have been", ...(r.added === undefined ? [] : ["Added", "Removed"]), "Change"], [["Jobs", n(r.jobsBefore), n(r.jobsAfter), ...(r.added === undefined ? [] : [n(r.added), n(r.removed ?? 0)]), change(r.jobsAfter - r.jobsBefore)]])}${r.companies ? `\n${n(r.companies)} companies. ` : "\n"}${n(r.boardsAdded)} hiring boards added from links in ads.`);
    const cs = [...new Set([...Object.keys(r.countriesBefore), ...Object.keys(r.countries)])].map((cc) => ({ cc, now: r.countries[cc] ?? 0, d: (r.countries[cc] ?? 0) - (r.countriesBefore[cc] ?? 0) }));
    const row = (c: (typeof cs)[number]) => [cell(countryName(c.cc)), n(c.now), change(c.d)];
    const moved = cs.filter((c) => c.d).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 10);
    out.push(`### Countries that changed most\n\n${table(["Country", "Jobs", "Change"], moved.map(row)) || "None changed.\n"}\n<details><summary>All countries, fewest jobs first</summary>\n\n${table(["Country", "Jobs", "Change"], cs.sort((a, b) => a.now - b.now).map(row))}\n</details>`);
  }
  if (r.sources.length) {
    const split = r.sources.some((s) => s.added !== undefined);
    out.push(`### Sources\n\n${table(["Source", "Boards due", "Read", "Didn't load", "Not reached", "Jobs found", "Jobs on site", ...(split ? ["Added", "Removed"] : []), "Change", "Minutes"], [...r.sources].sort((a, b) => b.siteAfter - a.siteAfter).map((s) => [cell(sourceName(s.source)), n(s.due), n(s.read), n(s.failed), n(s.missed), n(s.found), n(s.siteAfter), ...(split ? [n(s.added ?? 0), n(s.removed ?? 0)] : []), change(s.siteAfter - s.siteBefore), s.minutes.toFixed(1)]))}\n"Jobs found" is what this run read. "Jobs on site" also counts jobs kept from boards not due today, and leaves out duplicates.${split ? ' "Change" is added minus removed.' : ""}`);
    const errs = r.sources.flatMap((s) => s.errors.map((e) => [cell(sourceName(s.source)), cell(e.error), n(e.count), cell(e.examples.join(", "), 200)]));
    if (errs.length) out.push(`### Why boards didn't load\n\n${table(["Source", "Cause", "Boards", "For example"], errs)}`);
  }
  if (r.prepare) {
    const p = r.prepare;
    out.push(`### Preparation\n\n${table(["Step", "Worked", "Seconds", "Result"], p.steps.map((s) => [cell(s.name), s.ok ? "yes" : "**no**", s.seconds, cell([s.result, s.error && clean(s.error)].filter(Boolean).join(". "), 260)]))}\nBoards known: ${n(p.boardsBefore)} before, ${n(p.boardsAfter)} after.${p.finder ? ` The company finder visited ${n(p.finder.visited)} websites and saw ${n(p.finder.found)} boards, including known ones.` : ""}`);
  }
  return out.join("\n\n") + "\n";
}

const FILE = /^(\d{4}-\d{2}-\d{2})\.(?:md|json)$/;
const load = (dir: string): Map<string, RunLog[]> => new Map((existsSync(dir) ? readdirSync(dir) : []).filter((f) => FILE.test(f) && f.endsWith(".json")).sort().map((f) => {
  try { return [f.slice(0, 10), JSON.parse(readFileSync(join(dir, f), "utf8")).runs as RunLog[]]; } catch { return [f.slice(0, 10), []]; }
}));
export const history = (dir: string) => [...load(dir).values()].flat();

/** Adds the run to its day's file, or replaces it if that run is already there, and removes files older than 14 days. */
export function save(dir: string, run: RunLog) {
  mkdirSync(dir, { recursive: true });
  const day = run.at.slice(0, 10), days = load(dir);
  const runs = [...(days.get(day) ?? []).filter((r) => !run.id || r.id !== run.id), run].sort((a, b) => a.at.localeCompare(b.at)).slice(-KEEP_RUNS);
  days.set(day, runs);
  writeFileSync(join(dir, `${day}.json`), JSON.stringify({ date: day, runs }, null, 1) + "\n");
  writeFileSync(join(dir, `${day}.md`), `# Scan log, ${day}\n\n${runs.length > 1 ? `${runs.length} runs, newest first.\n\n` : ""}${[...runs].reverse().map(render).join("\n---\n\n")}`);
  const oldest = new Date(+new Date(day) - (KEEP_DAYS - 1) * 864e5).toISOString().slice(0, 10);
  for (const f of readdirSync(dir)) { const d = FILE.exec(f)?.[1]; if (d && d < oldest) rmSync(join(dir, f)); }
  const list = [...days].filter(([d, r]) => d >= oldest && r.length).reverse();
  writeFileSync(join(dir, "README.md"), `# Scan logs\n\nOne page per day, for the last ${KEEP_DAYS} days. If something looks wrong on the site, open that day.\n\n${table(["Day", "Result", "Jobs", "What stood out"], list.map(([d, r]) => { const last = r.at(-1)!; return [`[${d}](${d}.md)`, verdict(last), last.published || last.saved ? n(last.jobsAfter) : "not published", cell(last.reasons.slice(0, 3).map((x) => clean(x.text, 110)).join("; ") + (last.reasons.length > 3 ? `; and ${last.reasons.length - 3} more` : ""), 420)]; }))}\nThe .json files hold the same facts for programs.\n`);
}

export const runInfo = () => {
  const { GITHUB_RUN_ID: id, GITHUB_RUN_ATTEMPT: attempt = "1", GITHUB_SERVER_URL: host, GITHUB_REPOSITORY: repo } = process.env;
  return id ? { id: `${id}-${attempt}`, url: `${host}/${repo}/actions/runs/${id}` } : {};
};
/** Writes the log and the summary on the run's GitHub page. */
export function record(dir: string, facts: Facts): RunLog {
  const run: RunLog = { ...facts, ...judge(facts, history(dir).filter((r) => !facts.id || r.id !== facts.id)) };
  save(dir, run);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, render(run));
  console.log(`log: ${verdict(run)}${run.reasons.map((r) => `\n  - ${r.text}`).join("")}`);
  return run;
}

/** For a run that broke outside merge.ts: marks what is already logged as unfinished, or writes a short entry. */
export function recordFailure(dir: string, info: { id?: string; url?: string }, why: string, stored: boolean, prepare?: PrepareReport) {
  const old = history(dir).find((r) => info.id && r.id === info.id);
  if (old?.stopped) return old; // merge.ts already explained it
  const base: Facts = old ?? { at: new Date().toISOString(), ...info, full: false, published: false, jobsBefore: 0, jobsAfter: 0, companies: 0, countriesBefore: {}, countries: {}, sources: [], missing: [], prepare, boardsAdded: 0 };
  return record(dir, { ...base, published: false, stopped: why, ...(stored && { saved: true }) });
}
