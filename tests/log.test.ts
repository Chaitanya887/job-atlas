import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ADAPTERS } from "../scraper/adapters/index.ts";
import { clean, groupErrors, history, judge, plain, record, recordFailure, render, save, type RunLog, type SourceLog } from "../scraper/log.ts";
import { readShards } from "../scraper/store.ts";

const src = (over: Partial<SourceLog> = {}): SourceLog => ({ source: "lever", due: 100, read: 100, failed: 5, missed: 0, withJobs: 40, withJobsMissed: 0, found: 500, siteBefore: 500, siteAfter: 500, minutes: 3, finished: true, errors: [], ...over });
const run = (over: Partial<RunLog> = {}): RunLog => ({ at: "2026-12-24T01:20:00.000Z", full: false, published: true, jobsBefore: 10_000, jobsAfter: 10_050, companies: 900, countriesBefore: { DE: 1000, BH: 5 }, countries: { DE: 1010, BH: 5 }, sources: [src()], missing: [], boardsAdded: 0, reasons: [], notes: [], ...over });
const keys = (over: Partial<RunLog>, past: RunLog[] = []) => judge(run(over), past).reasons.map((r) => r.key);
const days = (k: number, over: Partial<RunLog> = {}) => Array.from({ length: k }, (_, i) => run({ at: `2026-12-${20 + i}T01:20:00.000Z`, ...over }));

describe("the verdict", () => {
  it("is OK on a normal day, with or without earlier logs", () => { expect(keys({})).toEqual([]); expect(keys({}, days(4))).toEqual([]); });
  it("is OK on the very first run", () => { expect(keys({ jobsBefore: 0, countriesBefore: {}, sources: [src({ siteBefore: 0 })] })).toEqual([]); });
  it("flags a sharp drop in all jobs or in one country", () => {
    expect(keys({ jobsAfter: 7000 })).toEqual(["total"]);
    expect(keys({ countries: { DE: 500, BH: 5 } })).toEqual(["country:DE"]);
    expect(keys({ countries: { BH: 5 } })).toEqual(["country:DE"]);
  });
  it("flags a level well below usual, even when the last run was just as low", () => {
    expect(keys({ jobsBefore: 7000, jobsAfter: 7000 }, days(4))).toEqual(["total"]);
  });
  it("ignores tiny countries", () => { expect(keys({ countries: { DE: 1010, BH: 0 } })).toEqual([]); });
  it("flags a dead source, a dead feed and one that found nothing", () => {
    expect(keys({ sources: [src({ failed: 98 })] })).toEqual(["source:lever"]);
    expect(keys({ sources: [src({ source: "jobicy", due: 1, read: 1, failed: 1, siteBefore: 3 })] })).toEqual(["source:jobicy"]);
    expect(keys({ sources: [src({ found: 0 })] })).toEqual(["source:lever"]);
  });
  it("compares failures with what is usual for that source", () => {
    const often = days(3, { sources: [src({ failed: 40 })] });
    expect(keys({ sources: [src({ failed: 45 })] }, often)).toEqual([]);
    expect(keys({ sources: [src({ failed: 45 })] }, days(3))).toEqual(["source:lever"]);
  });
  it("flags sources that never reported or stopped halfway", () => {
    expect(keys({ missing: ["ashby"] })).toEqual(["source:ashby"]);
    expect(keys({ missing: ["ashby", "lever", "workable", "workday"] })).toEqual(["missing"]);
    expect(keys({ sources: [src({ finished: false, crash: "out of memory" })] })).toEqual(["source:lever"]);
  });
  it("flags unread boards only when they had jobs", () => {
    expect(judge(run({ sources: [src({ missed: 30 })] }))).toMatchObject({ reasons: [], notes: [expect.stringContaining("30 of 100")] });
    expect(keys({ sources: [src({ missed: 30, withJobsMissed: 10 })] })).toEqual(["time:lever"]);
  });
  it("flags a damaged results file, and descriptions only when many failed", () => {
    expect(keys({ damaged: ["lever-0"], sources: [] })).toEqual(["source:lever"]);
    expect(keys({ sources: [src({ texts: 100, textsFailed: 60 })] })).toEqual(["texts:lever"]);
    expect(judge(run({ sources: [src({ texts: 100, textsFailed: 3 })] }))).toMatchObject({ reasons: [], notes: [expect.stringContaining("3 of 100")] });
  });
  it("does not flag a full scan for reading many dead boards or running out of time", () => {
    expect(keys({ full: true, sources: [src({ failed: 65, missed: 900, withJobsMissed: 10 })] }, days(4))).toEqual([]);
  });
  it("does not raise a flag every day for TokyoDev, which always refuses", () => {
    const step = { name: "TokyoDev", ok: false, seconds: 1, error: "Error: HTTP 403 https://www.tokyodev.com/companies", result: "so the previous entries were kept" };
    const { reasons, notes } = judge(run({ prepare: { at: "", boardsBefore: 1, boardsAfter: 1, steps: [step] } }));
    expect(reasons).toEqual([]); expect(notes.join()).toMatch(/TokyoDev/);
  });
  it("flags a sponsor list that failed, and says what was kept", () => {
    const { reasons } = judge(run({ prepare: { at: "", boardsBefore: 1, boardsAfter: 1, steps: [{ name: "UK register", ok: false, seconds: 3, error: "Error: HTTP 503 https://x.co", result: "so the list from 2026-12-20 was kept" }] } }));
    expect(reasons[0]!.text).toBe("UK register couldn't be refreshed, so the list from 2026-12-20 was kept. Cause: The site itself had a fault (HTTP 503)");
  });
  it("gives a refused publish as one reason, not one per country", () => { expect(keys({ published: false, stopped: "too few jobs", jobsAfter: 100, countries: {} })).toEqual(["stopped"]); });
  it("says since when a problem has been there", () => {
    const bad = days(2, { reasons: [{ key: "source:lever", text: "" }] });
    expect(judge(run({ sources: [src({ failed: 98 })] }), [run({ at: "2026-12-19T01:20:00.000Z" }), ...bad]).reasons[0]!.since).toBe("2026-12-20");
  });
});

describe("log files", () => {
  let dir = "";
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "ja-log-")); vi.stubEnv("GITHUB_STEP_SUMMARY", ""); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); vi.unstubAllEnvs(); });
  it("keep 14 days and leave other files alone", () => {
    writeFileSync(join(dir, "notes.md"), "x");
    for (let d = 1; d <= 20; d++) save(dir, run({ at: `2026-12-${String(d).padStart(2, "0")}T01:20:00.000Z` }));
    const md = readdirSync(dir).filter((f) => /^\d.*md$/.test(f)).sort();
    expect(md).toHaveLength(14); expect(md[0]).toBe("2026-12-07.md");
    expect(existsSync(join(dir, "2026-12-06.json"))).toBe(false); expect(existsSync(join(dir, "notes.md"))).toBe(true);
    expect(readFileSync(join(dir, "README.md"), "utf8").match(/\]\(2026/g)).toHaveLength(14);
  });
  it("keep both runs of one day, and replace a run written twice", () => {
    save(dir, run({ id: "1-1" })); save(dir, run({ id: "2-1", at: "2026-12-24T09:00:00.000Z" })); save(dir, run({ id: "2-1", at: "2026-12-24T09:00:00.000Z", jobsAfter: 1 }));
    expect(history(dir).map((r) => r.jobsAfter)).toEqual([10_050, 1]);
    const md = readFileSync(join(dir, "2026-12-24.md"), "utf8");
    expect(md.indexOf("09:00 UTC")).toBeLessThan(md.indexOf("01:20 UTC"));
  });
  it("survive a damaged file", () => { writeFileSync(join(dir, "2026-12-23.json"), "{"); expect(history(dir)).toEqual([]); });
  it("explain a run that broke elsewhere", () => {
    recordFailure(dir, { id: "1-1" }, "this step failed: prepare", false);
    expect(history(dir)[0]!.reasons).toMatchObject([{ key: "stopped" }]);
    record(dir, run({ id: "2-1" })); recordFailure(dir, { id: "2-1" }, "this step failed: pages", true);
    expect(history(dir).find((r) => r.id === "2-1")).toMatchObject({ published: false, saved: true, jobsAfter: 10_050 });
    record(dir, { ...run({ id: "3-1" }), published: false, stopped: "too few jobs" }); recordFailure(dir, { id: "3-1" }, "step failed", false);
    expect(history(dir).find((r) => r.id === "3-1")!.stopped).toBe("too few jobs");
  });
});

describe("text in public logs", () => {
  it("hides secrets, addresses, search strings and folders", () => {
    expect(clean("HTTP 500 https://user:pw@x.co/a?key=abc&t=1 now")).toBe("HTTP 500 https://x.co/a now");
    expect(clean("Authorization: Bearer abcdefghijkl")).not.toContain("abcdefghijkl");
    expect(clean("token ghp_abcdefghijklmnop123 jo@x.co")).not.toMatch(/ghp_|jo@/);
    for (const p of ["C:\\Users\\Jo\\app\\x.ts", "file:///C:/Users/Jo/x.ts", "/home/runner/work/x.ts"]) expect(clean(`Error at ${p}`)).toBe("Error at (path)");
    expect(clean("x".repeat(999))).toHaveLength(160);
  });
  it("cannot break the tables", () => {
    const md = render(run({ sources: [src({ errors: groupErrors([{ key: "workday:a|b|c", error: "odd <b>\n| x" }]) })] }));
    expect(md).toContain("a\\|b\\|c"); expect(md).toContain("&lt;b&gt; \\| x");
  });
  it("puts errors into words", () => {
    expect(plain("Error: HTTP 404 https://x.co")).toMatch(/closed or moved/);
    expect(plain("Error: redirected to a web page: acme.bamboohr.com/login.php")).toBe("The account is closed or its page is private");
    expect(plain("TimeoutError: The operation was aborted due to timeout")).toMatch(/too long/);
    expect(plain("TypeError: fetch failed ECONNREFUSED")).toBe("Couldn't connect to the site (ECONNREFUSED)");
  });
});

it("skips a damaged results file and keeps the rest", () => {
  const dir = mkdtempSync(join(tmpdir(), "ja-shards-")); vi.spyOn(console, "warn").mockImplementation(() => {});
  writeFileSync(join(dir, "lever-0.json"), '{"ats":"lever","resu'); writeFileSync(join(dir, "ashby-0.json"), '{"ats":"ashby","results":[]}'); writeFileSync(join(dir, "x.json.tmp"), "{");
  expect(readShards(dir)).toMatchObject({ shards: [{ ats: "ashby" }], damaged: ["lever-0"] });
  rmSync(dir, { recursive: true, force: true });
});

it("the daily scan runs every source, so none can be reported missing by mistake", () => {
  const matrix = /ats: \[([^\]]+)\]/.exec(readFileSync(".github/workflows/daily.yml", "utf8"))![1]!.split(",").map((s) => s.trim());
  expect(matrix.sort()).toEqual(Object.keys(ADAPTERS).sort());
});
