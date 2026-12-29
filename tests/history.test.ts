import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { csvObjects } from "../scraper/csv.ts";
import { combine, page, rowsOf, toCsv, update, type Row } from "../scraper/history.ts";
import { save, type RunLog, type SourceLog } from "../scraper/log.ts";

const src = (over: Partial<SourceLog> = {}): SourceLog => ({ source: "lever", due: 100, read: 100, failed: 0, missed: 0, withJobs: 40, withJobsMissed: 0, found: 500, siteBefore: 500, siteAfter: 505, added: 12, removed: 7, minutes: 3, finished: true, errors: [], ...over });
const run = (over: Partial<RunLog> = {}): RunLog => ({ id: "1-1", at: "2026-12-24T01:20:00.000Z", full: false, published: true, jobsBefore: 500, jobsAfter: 505, added: 12, removed: 7, continents: { Europe: 300, Asia: 200, Remote: 5 }, companies: 9, countriesBefore: {}, countries: {}, sources: [src()], missing: [], boardsAdded: 0, reasons: [], notes: [], ...over });
const find = (rows: Row[], name: string) => rows.find((r) => r.name === name)!;

describe("one scan", () => {
  it("records what was added and removed, and the total per site and continent", () => {
    const rows = rowsOf(run());
    expect(find(rows, "All jobs")).toMatchObject({ date: "2026-12-24", time_utc: "01:20", result: "OK", added: "12", removed: "7", total: "505" });
    expect(find(rows, "Lever")).toMatchObject({ scope: "site", added: "12", removed: "7", total: "505", problem: "" });
    expect(find(rows, "Europe")).toMatchObject({ scope: "continent", total: "300" });
    expect(find(rows, "Africa").total).toBe("0");
  });
  it("says what went wrong at a site", () => {
    const e = (error: string, count: number) => ({ error, count, examples: [] });
    const rows = rowsOf(run({ missing: ["ashby"], sources: [
      src({ missed: 1200, errors: [e("Page not found, usually a closed or moved board (HTTP 404)", 3), e('The answer had a new format, so our reader may need an update (SyntaxError: Unexpected token "<")', 1)] }),
      src({ source: "jobicy", due: 1, errors: [e("The site itself had a fault (HTTP 503)", 1)] }),
      src({ source: "workday", finished: false, crash: "out of memory" }),
    ] }));
    expect(find(rows, "Lever").problem).toBe("Page not found (HTTP 404): 3 of 100 pages; The answer had a new format: 1 of 100 pages; Out of time: 1,200 pages left for later");
    expect(find(rows, "Jobicy").problem).toBe("The site itself had a fault (HTTP 503)");
    expect(find(rows, "Workday").problem).toBe("Stopped early: out of memory");
    expect(find(rows, "Ashby")).toMatchObject({ total: "", problem: "Never reported back" });
  });
  it("keeps the old total when nothing was published", () => {
    const rows = rowsOf(run({ published: false, stopped: "too few jobs", jobsAfter: 10, reasons: [{ key: "stopped", text: "Nothing was published" }] }));
    expect(find(rows, "All jobs")).toMatchObject({ result: "Not published", added: "", removed: "", total: "500", problem: "Nothing was published" });
    expect(rows.some((r) => r.scope === "continent")).toBe(false);
  });
});

describe("the whole history", () => {
  const later = run({ id: "2-1", at: "2026-12-25T01:20:00.000Z" });
  it("adds each scan once, oldest first", () => {
    const rows = combine(combine([], [later]), [run(), later]);
    expect([...new Set(rows.map((r) => r.run))]).toEqual(["1-1", "2-1"]);
    expect(combine(rows, [run(), later])).toEqual(rows);
  });
  it("refreshes a scan that failed after it was recorded", () => {
    expect(find(combine(combine([], [run()]), [run({ published: false, saved: true })]), "All jobs")).toMatchObject({ result: "Website not updated", total: "505" });
  });
  it("does not replace good numbers with an older kind of log", () => {
    const old = combine([], [run()]);
    expect(combine(old, [run({ continents: undefined, added: undefined, sources: [] })])).toEqual(old);
  });
  it("survives being written and read back", () => {
    const rows = rowsOf(run({ reasons: [{ key: "x", text: 'a "quoted", tricky reason' }] }));
    expect(csvObjects(toCsv(rows))).toEqual(rows);
  });
  it("shows the newest scan first and limits the site tables", () => {
    const many = Array.from({ length: 40 }, (_, i) => run({ id: `${i}-1`, at: new Date(Date.UTC(2026, 11, 24 + i, 1)).toISOString() }));
    const md = page(combine([], many));
    expect(md.match(/<details/g)).toHaveLength(30);
    expect(md.match(/^\| 20\d\d-/gm)).toHaveLength(40);
    expect(md.indexOf("2027-02-01")).toBeLessThan(md.indexOf("2027-01-31"));
    expect(md).toContain("| Lever | +12 | −7 | 505 |");
  });
  it("stays short enough for GitHub to show after three years", () => {
    const many = Array.from({ length: 1100 }, (_, i) => run({ id: `${i}-1`, at: new Date(Date.UTC(2026, 11, 24 + i, 1)).toISOString(), sources: Array.from({ length: 26 }, () => src()), reasons: i % 4 ? [] : [{ key: "x", text: "y".repeat(200) }] }));
    expect(page(combine([], many)).length).toBeLessThan(500_000);
  });
});

describe("files", () => {
  let dir = "";
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "ja-history-")); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
  it("outlive the 14-day logs", () => {
    const logs = join(dir, "logs"), out = join(dir, "history");
    for (let d = 1; d <= 20; d++) { save(logs, run({ id: `${d}-1`, at: `2026-12-${String(d).padStart(2, "0")}T01:20:00.000Z` })); update(logs, out, join(dir, "scans")); }
    expect(new Set(csvObjects(readFileSync(join(out, "scans.csv"), "utf8")).map((r) => r.run)).size).toBe(20);
    expect(readFileSync(join(out, "README.md"), "utf8")).toContain("2026-12-01 01:20");
  });
});
