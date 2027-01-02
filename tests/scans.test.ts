import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { publishHistory, update } from "../scraper/history.ts";
import { recordFailure, save, type RunLog } from "../scraper/log.ts";
import { agesOf, check, countJobs, countPages, fileName, pickJobs, saveCounts } from "../scraper/scans.ts";
import { companiesIn, hiringIn, split, total, type ScanCounts, type ScanIndex } from "../shared/scans.ts";
import type { Board, Job } from "../shared/types.ts";

const job = (id: string, ccs: string[], over: Partial<Job> = {}): Job => ({ id, title: "Developer", board: "lever:x", company: "Acme", places: ccs.map((cc) => ({ cc, name: "" })), role: "backend", seniority: "mid", remote: false, firstSeen: "", lastSeen: "", url: "", visa: { s: "unknown" }, lang: { s: "english" }, tech: [], read: true, ...over });
const who = (name: string) => ({ id: name.toLowerCase(), name });
const prev = [job("1", ["DE"]), job("2", ["DE", "US"]), job("3", ["US"], { company: "Gone" })];
const now = [...prev.slice(0, 2), job("4", ["DE", "US", "JP"], { company: "Constructor", role: "ml" }), job("5", ["RM"], { remote: true, rem: { s: "india" } })];
const counted: ScanCounts = { ...countJobs(prev, now, who), checks: [] };
const all = (c = counted) => Object.fromEntries(Object.entries(c.places).map(([k, p]) => [k, p.all]));
const pick = (...cc: string[]) => new Set(cc);

describe("counting", () => {
  it("leaves paid online tasks out of who is hiring, but not out of the totals", () => {
    const c = countJobs(prev, [...now, job("6", ["JP"], { company: "Tasks", task: true })], who);
    expect(Object.keys(c.hiring)).not.toContain("tasks"); expect(c.places.JP!.all[0]).toBe(1);
  });
  it("counts a job in several chosen countries once", () => {
    expect(total(all(), pick())).toEqual([4, 2, 1]);
    expect(total(all(), pick("DE", "US", "JP"))).toEqual([3, 1, 1]);
    expect(total(all(), pick("US"))).toEqual([2, 1, 1]);
    expect(total(all(), pick("FR"))).toEqual([0, 0, 0]);
  });
  it("splits by role and by who may apply, for the chosen countries", () => {
    expect(split(counted.places, "role", pick("JP"))).toEqual({ ml: [1, 1, 0] });
    expect(split(counted.places, "remote", pick())).toEqual({ india: [1, 1, 0] });
  });
  it("counts companies once, also ones named like a built-in word", () => {
    expect(companiesIn(counted, pick())).toBe(2);
    expect(companiesIn(counted, pick("JP"))).toBe(1);
    expect(hiringIn(counted, pick("JP"))).toEqual([{ id: "constructor", name: "Constructor", jobs: 1 }]);
    expect(companiesIn(JSON.parse(JSON.stringify(counted)), pick("DE"))).toBe(2);
  });
  it("sorts pages into with jobs, quiet, not loading and never read", () => {
    const b = (over: Partial<Board>): Board => ({ ats: "lever", slug: "x", name: "", url: "", ...over });
    expect(countPages([b({ relevant: true, lastOk: "x" }), b({ relevant: true, lastOk: "x", fails: 1 }), b({ lastOk: "x", fails: 2 }), b({ lastOk: "x", fails: 3 }), b({ fails: 1 }), b({})])).toEqual({ lever: [2, 1, 2, 1] });
  });
  it("notices numbers that don't add up", () => {
    const log = { jobsBefore: 3, jobsAfter: 4, countries: { DE: 3, US: 2, JP: 1, RM: 1 }, sources: [{ source: "lever", siteAfter: 4 }] } as unknown as RunLog;
    expect(check(counted, log)).toEqual([]);
    expect(check(counted, { ...log, jobsBefore: 9 })).toHaveLength(1);
    expect(check({ ...counted, changes: false }, { ...log, jobsBefore: 9 })).toEqual([]);
    expect(check(counted, { ...log, countries: { DE: 1 }, sources: [{ source: "lever", siteAfter: 1 }] } as unknown as RunLog)).toHaveLength(2);
  });
});

describe("new jobs for the report", () => {
  const good = (id: string, over: Partial<Job> = {}) => job(id, ["DE"], { title: `Job ${id}`, company: `C${id}`, posted: "2026-12-30", url: "https://x.test/" + id, visa: { s: "sponsor", e: "UK register" }, ...over });
  const picked = (now: Job[], prev: Job[] = []) => pickJobs(prev, now, who, "2027-01-02").map((p) => p.title.slice(4));
  it("takes only new, recent, English ones with good visa signs", () => {
    expect(picked([good("a"), good("old", { posted: "2026-12-25" }), good("edge", { posted: "2026-12-26" }), good("undated", { posted: undefined }), good("german", { lang: { s: "needed" } }), good("unread", { lang: undefined }), good("task", { task: true }), good("maybe", { visa: { s: "possible" } }), good("before", { visa: { s: "past" } }), good("no", { visa: { s: "none" } }), good("link", { url: "javascript:x" }), good("had")], [good("had")])).toEqual(["a", "edge"]);
    expect(picked([])).toEqual([]);
  });
  it("puts visas in the ad first, then the newest", () => { expect(picked([good("a"), good("b", { posted: "2027-01-01" }), good("c", { posted: "2026-12-28", visa: { s: "stated", e: "We sponsor visas." } })])).toEqual(["c", "b", "a"]); });
  it("leaves out an ad when its visa wording is at all doubtful", () => {
    const says = (e?: string) => picked([good("a", { visa: { s: "stated", ...(e && { e }) } })]).length;
    for (const e of ["Visa sponsorship is available.", "ビザサポートあり", "We’ll sponsor your visa to move to the US.", "Relocation and visa support.", "Visa sponsorship: Yes", "Hybrid office policy, with visa sponsorship available", "Niantic Spatial sponsors work visas for many roles.", "TokyoDev says people can apply for this job from abroad, which normally means the company arranges the visa."]) expect([e, says(e)]).toEqual([e, 1]);
    for (const e of [undefined, "We don’t sponsor visas.", "This position isNOTeligible for Visa sponsorship.", "Visa support only for internal staff.", "Geen visumsponsoring.", "Visa help if you have an existing permit.", "Clearance will be available.", "**VISA Sponsorship:**", "Visa Sponsorship", "We’re already helping customers, including Google, and Visa, go to market.", "This position is ineligible for visa sponsorship.", "Visa sponsorship and relocation support for a move to NYC (after 2 years' tenure)", "We simplify complex processes, including passports and travel visas.", "ビザサポートなし", "We will consider sponsoring visas for applicants in the US that need work authorization.", "We require US work authorization, but are open to O-1 visa sponsorship."]) expect([e, says(e)]).toEqual([e, 0]);
  });
  it("takes at most two per company, each title once, and ten in all", () => {
    const same = { company: "Big" };
    expect(picked([good("1", same), good("2", same), good("3", same)])).toEqual(["1", "2"]);
    expect(picked([good("1", { ...same, title: "Job x" }), good("2", { ...same, title: "Job X" }), good("3", { ...same, title: "Job y" })])).toEqual(["x", "y"]);
    expect(picked(Array.from({ length: 15 }, (_, i) => good(String(i))))).toHaveLength(10);
  });
  it("keeps only what the report shows", () => { expect(Object.keys(pickJobs([], [good("a")], who, "2027-01-02")[0]!)).toEqual(["title", "company", "places", "visa", "posted", "url", "proof"]); });
});

describe("how new the added jobs are", () => {
  it("counts every added job once, by the day it was posted", () => {
    const at = (id: string, posted?: string) => job(id, ["DE"], { posted });
    const x = agesOf([at("had", "2027-01-01")], [at("had", "2027-01-01"), at("a", "2027-01-02"), at("b", "2026-12-26"), at("c", "2026-12-25"), at("d", "2026-12-03"), at("e", "2026-12-02"), at("f", "2026-10-04"), at("g", "2025-01-01"), at("h")], "2027-01-02");
    expect(x).toEqual({ week: 2, month: 2, quarter: 2, older: 1, undated: 1 });
  });
});

it("notices when the added jobs by age don't add up", () => {
  const run = { jobsBefore: 3, jobsAfter: 4, countries: { DE: 3, US: 2, JP: 1, RM: 1 }, sources: [{ source: "lever", siteAfter: 4 }] } as unknown as RunLog, ages = { week: 2, month: 0, quarter: 0, older: 0, undated: 0 };
  expect(check({ ...counted, ages }, run)).toEqual([]); expect(check({ ...counted, ages: { ...ages, week: 1 } }, run)).toEqual(["The added jobs by age add up to 1, not 2."]);
});

describe("files", () => {
  let dir = "", logs = "", hist = "", counts = "", out = "";
  const run = (day: number, over: Partial<RunLog> = {}): RunLog => ({ id: `${day}-1`, at: `2026-12-${String(day).padStart(2, "0")}T01:34:00.000Z`, full: false, published: true, jobsBefore: 3, jobsAfter: 4, added: 2, removed: 1, continents: { Europe: 3 }, companies: 2, countriesBefore: {}, countries: { DE: 3 }, sources: [], missing: [], boardsAdded: 0, reasons: [], notes: [], ...over });
  const scan = (r: RunLog) => { save(logs, r); saveCounts(counts, r, { ...counted, pages: {}, checks: [] }); };
  const index = () => JSON.parse(readFileSync(join(out, "index.json"), "utf8")) as ScanIndex;
  const publish = () => publishHistory(logs, hist, counts, out);
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "ja-scans-")); [logs, hist, counts, out] = ["logs", "history", "scans", "out"].map((d) => join(dir, d)) as [string, string, string, string]; vi.stubEnv("GITHUB_STEP_SUMMARY", ""); vi.spyOn(console, "warn").mockImplementation(() => {}); vi.spyOn(console, "log").mockImplementation(() => {}); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("keep every scan, long after its log is gone, and never touch a finished one", () => {
    const first = join(hist, "details", fileName(run(1))); let written = 0;
    for (let d = 1; d <= 20; d++) { scan(run(d)); update(logs, hist, counts); if (d === 1) written = statSync(first).mtimeMs; }
    expect(readdirSync(join(hist, "details"))).toHaveLength(20);
    expect(readdirSync(counts)).toHaveLength(14);
    expect(statSync(first).mtimeMs).toBe(written);
    expect(publish()).toBe(20);
    expect(index().scans[0]).toMatchObject({ id: "1-1", added: 2, places: { DE: [1] }, file: "2026-12-01_1-1.json" });
  });
  it("catch up after a day when the history couldn't be saved", () => {
    scan(run(1)); scan(run(2)); update(logs, hist, counts);
    expect(JSON.parse(readFileSync(join(hist, "details", fileName(run(1))), "utf8")).counts.places.DE.all).toEqual([1]);
  });
  it("show a new scan on the site before it is in the history", () => {
    scan(run(1)); update(logs, hist, counts); scan(run(2)); publish();
    expect(index().scans.map((s) => s.id)).toEqual(["1-1", "2-1"]);
    expect((JSON.parse(readFileSync(join(out, "2026-12-02_2-1.json"), "utf8")) as ScanCounts).changes).toBe(true);
  });
  it("show a scan that failed, with the reason and without job counts", () => {
    scan(run(1)); recordFailure(logs, { id: "2-1" }, "this step failed: prepare", false); update(logs, hist, counts); publish();
    const last = index().scans.at(-1)!;
    expect(last).toMatchObject({ published: false, reasons: [{ key: "stopped" }] }); expect(last.file).toBeUndefined();
  });
  it("keep the counts of a scan whose website step failed later", () => {
    scan(run(1)); update(logs, hist, counts); rmSync(counts, { recursive: true }); recordFailure(logs, { id: "1-1" }, "this step failed: pages", true); update(logs, hist, counts); publish();
    expect(index().scans[0]).toMatchObject({ published: false, saved: true, file: "2026-12-01_1-1.json" });
  });
  it("lose one scan's details when its file is damaged or from a newer version, not the rest", () => {
    scan(run(1)); scan(run(2)); scan(run(3)); update(logs, hist, counts); rmSync(logs, { recursive: true });
    writeFileSync(join(hist, "details", fileName(run(2))), '{"v":1,"fac'); writeFileSync(join(hist, "details", fileName(run(3))), '{"v":99}');
    publish();
    expect(index().scans.map((s) => [s.id, s.jobsAfter, !!s.file])).toEqual([["1-1", 4, true], ["2-1", 4, false], ["3-1", 4, false]]);
  });
  it("work with no history at all", () => { mkdirSync(logs); expect(publish()).toBe(0); expect(index().scans).toEqual([]); });
});
