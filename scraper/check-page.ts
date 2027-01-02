/**
 * Opens the published report in a real browser and compares what it says with the stored data, which it counts again from the jobs themselves.
 * Ends with an error when anything differs. STATE_DIR is the stored data, SITE_URL the site, PW_CHANNEL the browser.
 */
import { chromium, type Page } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { live, type ScanCounts, type ScanIndex } from "../shared/scans.ts";
import { sourceName } from "../shared/sources.ts";
import type { Job } from "../shared/types.ts";
import { history, type RunLog } from "./log.ts";
import { fileName, gather } from "./scans.ts";

export interface Shown { numbers: (number | undefined)[]; countries: Record<string, number[]>; sites: Record<string, number[]>; ages: number[]; picks: { url: string; proof: string }[]; text: string }
/** Everything that differs, in words. */
export function compare(s: Shown, run: RunLog, jobs: Job[], counts: ScanCounts | undefined, alone: boolean): string[] {
  const out: string[] = [], same = (what: string, shown?: number, real?: number) => { if (shown !== real) out.push(`${what}: the page says ${shown ?? "nothing"}, the data says ${real ?? "nothing"}.`); };
  const tally = (list: Job[], by: (j: Job) => string[]) => { const m: Record<string, number> = {}; for (const j of list) for (const k of new Set(by(j))) m[k] = (m[k] ?? 0) + 1; return m; };
  for (const bad of [/This part couldn't be shown/, /These didn't load/, /\bNaN\b/, /\bundefined\b/]) if (bad.test(s.text)) out.push(`The page contains “${bad.source}”.`);
  same("Jobs on the site", s.numbers[0], jobs.length); same("Added", s.numbers[1], run.added); same("Removed", s.numbers[2], run.removed);
  if (run.added !== undefined && run.removed !== undefined) same("Before, plus added, minus removed", run.jobsBefore + run.added - run.removed, jobs.length);
  // Jobs carry the day they were first seen. With one scan that day, they are exactly the added ones.
  const fresh = alone ? jobs.filter((j) => j.firstSeen === run.at.slice(0, 10)) : undefined;
  const at = (j: Job) => j.places.map((p) => p.cc), on = (j: Job) => [sourceName(j.board.split(":")[0]!)];
  for (const [what, shown, by] of [["Country", s.countries, at], ["Site", s.sites, on]] as const) {
    const real = tally(jobs, by), added = fresh && tally(fresh, by);
    for (const k of new Set([...Object.keys(real), ...Object.keys(shown)])) { same(`${what} ${k}, jobs now`, shown[k]?.[2] ?? 0, real[k] ?? 0); if (added) same(`${what} ${k}, added`, shown[k]?.[0] ?? 0, added[k] ?? 0); }
  }
  const sites = Object.values(s.sites), sum = (i: number) => sites.reduce((n, x) => n + (x[i] ?? 0), 0);
  same("Added on all sites", sum(0), run.added); same("Removed on all sites", sum(1), run.removed);
  if (!counts) out.push("This scan's details are missing."); else {
    if (counts.ages) same("Added by age", s.ages.reduce((a, b) => a + b, 0), run.added);
    same("Recommended jobs", s.picks.length, counts.picks?.length ?? 0);
    const byUrl = Map.groupBy(jobs, (j) => j.url);
    for (const p of s.picks) {
      const j = byUrl.get(p.url)?.find((x) => x.visa.s === "stated" || x.visa.s === "sponsor");
      if (!j) out.push(`A recommended job isn't stored, or has no good visa sign: ${p.url}`);
      else if (!j.visa.e || !p.proof.includes(j.visa.e.slice(0, 190))) out.push(`The reason shown for a recommended job isn't the stored one: ${p.url}`);
    }
  }
  return out;
}

const int = (t: string) => { const d = t.replace(/\D/g, ""); return d ? Number(d) : undefined; };
async function read(page: Page): Promise<Shown> {
  const art = page.getByRole("article", { name: "Daily report" });
  await page.locator('article[aria-label="Daily report"][aria-busy="false"]').waitFor();
  for (const b = art.getByRole("button", { name: /^Show all \d+$/ }); await b.count();) await b.first().click();
  const raw = await page.evaluate(() => {
    const art = document.querySelector('article[aria-label="Daily report"]')!, text = (e?: Element | null) => (e as HTMLElement | null)?.innerText ?? "";
    const rows = (n: string) => [...art.querySelectorAll(`[role=region][aria-label="${n}"] tbody tr`)].map((r) => { const c = [...(r as HTMLTableRowElement).cells]; return { key: r.querySelector('a[href*="country="]')?.getAttribute("href")?.split("country=")[1] ?? text(c[0]).split("\n")[0]!.trim(), v: c.slice(-3).map(text) }; });
    return { numbers: [...art.querySelectorAll('section[aria-label="The numbers"] dd')].map((d) => text(d.firstElementChild)), countries: rows("Countries"), sites: rows("Job sites"),
      ages: [...art.querySelectorAll('section[aria-label$=" added jobs"] table td:last-child')].map(text), picks: [...art.querySelectorAll('section[aria-label="New jobs worth a look"] li')].map((li) => ({ url: li.querySelector("a")!.getAttribute("href")!, proof: text(li.querySelector("p:last-child")) })), text: text(art) };
  });
  const map = (rows: { key: string; v: string[] }[]) => Object.fromEntries(rows.map((r) => [r.key, r.v.map((x) => int(x) ?? 0)]));
  return { numbers: raw.numbers.map(int), countries: map(raw.countries), sites: map(raw.sites), ages: raw.ages.map((x) => int(x) ?? 0), picks: raw.picks, text: raw.text };
}

async function main() {
  const state = process.env.STATE_DIR ?? "state", site = process.env.SITE_URL ?? "https://chaitanya887.github.io/job-atlas/", minutes = Number(process.env.WAIT_MINUTES ?? 10);
  const runs = history(join(state, "logs")), run = runs.at(-1);
  if (!run) { console.log("No scan is stored yet"); return; }
  // A new version can take a few minutes to reach every visitor.
  let newest: string | undefined;
  for (let i = 0; ; i++) {
    newest = await fetch(`${site}data/scans/index.json?check=${Date.now()}`).then((r) => r.json() as Promise<ScanIndex>).then((x) => x.scans.at(-1)?.id).catch((e) => { console.log(String(e)); return undefined; });
    if (newest === (run.id ?? run.at) || i >= minutes * 2) break;
    await new Promise((r) => setTimeout(r, 30_000));
  }
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL }), problems: string[] = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }); page.setDefaultTimeout(60_000); await page.addInitScript({ content: "globalThis.__name = (f) => f" }); /* tsx adds calls to it */ page.on("pageerror", (e) => problems.push(`The page crashed: ${e.message}`));
    await page.goto(`${site}report/`); await page.getByRole("combobox", { name: "Scan" }).waitFor();
    const open = await page.getByRole("combobox", { name: "Scan" }).inputValue();
    if (open !== (run.id ?? run.at)) problems.push(`The newest report is of scan ${open}, but the newest stored scan is ${run.id ?? run.at}.`);
    else if (!live(run)) { const text = await page.getByRole("region", { name: "Result" }).innerText(); if (!text.includes("The scan failed")) problems.push("The scan failed, but the report doesn't say so."); }
    else {
      const jobs = readdirSync(join(state, "jobs")).filter((f) => f.endsWith(".json")).flatMap((f) => JSON.parse(readFileSync(join(state, "jobs", f), "utf8")) as Job[]), counts = gather(process.env.HISTORY_DIR ?? "history/details", runs, join(state, "scans")).get(fileName(run))?.counts;
      const shown = await read(page), alone = runs.filter((r) => live(r) && r.at.slice(0, 10) === run.at.slice(0, 10)).length === 1;
      problems.push(...compare(shown, run, jobs, counts, alone));
      if (!problems.length) console.log(`✅ The report is right: ${jobs.length} jobs, ${Object.keys(shown.countries).length} countries, ${Object.keys(shown.sites).length} sites and ${shown.picks.length} recommended jobs match the stored data.`);
    }
  } finally { await browser.close(); }
  for (const p of problems.slice(0, 20)) console.log(`::warning::${p}`);
  if (problems.length) { console.log(`${problems.length} differences`); process.exitCode = 1; }
}
if (process.argv[1]?.endsWith("check-page.ts")) await main();
