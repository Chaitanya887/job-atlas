import { describe, expect, it } from "vitest";
import type { Job } from "../shared/types.ts";
import type { ScanCounts } from "../shared/scans.ts";
import type { RunLog } from "../scraper/log.ts";
import { compare, type Shown } from "../scraper/check-page.ts";
import { publishScans } from "../scraper/scans.ts";
import { decide, mayRebuild, type Run } from "../scraper/watch.ts";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const run = (at: string, over: Partial<Run> = {}): Run => ({ status: "completed", conclusion: "success", event: "workflow_dispatch", createdAt: `2027-01-${at}:00Z`, ...over });
const done = (at: string, published = true) => ({ at: `2027-01-${at}:00.000Z`, published });
const next = (now: string, scans: Run[], logged: { at: string; published: boolean; saved?: boolean }[], rebuilds: Run[] = []) => decide(`2027-01-${now}:00.000Z`, scans, rebuilds, logged).next;

describe("every day gets a report", () => {
  const before = [run("02T00:30")], log = [done("02T01:33")];
  it("only checks the page when today's scan is stored", () => { expect(next("03T02:30", [...before, run("03T00:30")], [...log, done("03T01:33")])).toBe("check"); });
  it("starts the scan when the timer didn't", () => { expect(next("03T02:30", before, log)).toBe("scan"); expect(decide("2027-01-03T02:30:00.000Z", before, [], log).why).toContain("timer didn't start"); });
  it("doesn't start one before it is due, so the timer's own isn't doubled", () => expect(next("03T00:10", before, log)).toBe("check"));
  it("waits while something is going", () => { for (const status of ["in_progress", "queued"]) { expect(next("03T02:30", [run("03T00:30", { status })], log)).toBe("wait"); expect(next("03T02:30", before, log, [run("03T02:29", { status })])).toBe("wait"); } });
  it("tries a failed scan once more, and no more than that", () => {
    const failed = [...before, run("03T00:30", { conclusion: "failure" })], seen = [...log, done("03T01:10", false)];
    expect(next("03T01:40", failed, seen)).toBe("scan"); expect(next("03T04:00", [...failed, run("03T01:50", { conclusion: "failure" })], [...seen, done("03T03:00", false)])).toBe("check");
  });
  it("doesn't scan again when only publishing failed", () => expect(next("03T02:30", [run("03T00:30", { conclusion: "failure" })], [{ ...done("03T01:33", false), saved: true }])).toBe("check"));
  it("stops rebuilding after a few tries, not counting those after a push", () => {
    const r = (n: number, event = "workflow_dispatch") => Array.from({ length: n }, () => run("03T05:00", { event })), now = "2027-01-03T06:00:00.000Z";
    expect([mayRebuild(now, r(2)), mayRebuild(now, r(3)), mayRebuild(now, r(9, "push")), mayRebuild("2027-01-04T06:00:00.000Z", r(3))]).toEqual([true, false, true, true]);
  });
});

describe("comparing the page with the data", () => {
  const job = (id: string, cc: string, firstSeen: string, over: Partial<Job> = {}) => ({ id, url: `https://x/${id}`, board: "lever:a", places: [{ cc, name: "" }], firstSeen, visa: { s: "unknown" }, ...over }) as Job;
  const jobs = [job("a", "DE", "2027-01-02"), job("b", "DE", "2027-01-03", { visa: { s: "stated", e: "We sponsor visas." } }), job("c", "JP", "2027-01-03")];
  const log = { at: "2027-01-03T01:33:00.000Z", published: true, jobsBefore: 2, jobsAfter: 3, added: 2, removed: 1 } as RunLog, counts = { ages: {}, picks: [{}] } as unknown as ScanCounts;
  const page = (over: Partial<Shown> = {}): Shown => ({ numbers: [3, 2, 1, 2], countries: { DE: [1, 1, 2], JP: [1, 0, 1] }, sites: { Lever: [2, 1, 3] }, ages: [2, 0], picks: [{ url: "https://x/b", proof: "The ad says: “We sponsor visas.”" }], text: "", ...over });
  const wrong = (over: Partial<Shown>, c: ScanCounts | undefined = counts) => compare(page(over), log, jobs, c, true);
  it("finds nothing on a correct page", () => expect(wrong({})).toEqual([]));
  it("notices every kind of mistake", () => {
    expect(wrong({ numbers: [4, 2, 1] })).toEqual(["Jobs on the site: the page says 4, the data says 3."]);
    expect(wrong({ countries: { DE: [1, 1, 2] } })).toHaveLength(2); // a country is missing: its jobs and its added jobs
    expect(wrong({ countries: { DE: [2, 1, 2], JP: [1, 0, 1] } })).toEqual(["Country DE, added: the page says 2, the data says 1."]);
    expect(wrong({ ages: [1, 0] })[0]).toContain("Added by age"); expect(wrong({ picks: [] })[0]).toContain("Recommended jobs");
    expect(wrong({ picks: [{ url: "https://x/c", proof: "" }] })[0]).toContain("no good visa sign"); expect(wrong({ picks: [{ url: "https://x/b", proof: "We love visas." }] })[0]).toContain("isn't the stored one");
    expect(wrong({ text: "This part couldn't be shown for this scan." })).toHaveLength(1); expect(compare(page(), log, jobs, undefined, true)).toEqual(["This scan's details are missing."]);
  });
});

it("marks a scan that lost a part earlier ones have, but not the ones from before", () => {
  const file = (d: number, counts?: object, published = true) => [`2027-01-0${d}_x.json`, { v: 1, facts: { id: `${d}`, at: `2027-01-0${d}T01:00:00.000Z`, published, jobsAfter: 1 }, ...(counts && { counts: { v: 1, places: {}, ...counts } }) }] as never;
  const out = join(mkdtempSync(join(tmpdir(), "scans-")), "o"); publishScans(out, new Map([file(1), file(2, {}), file(3, { picks: [] }), file(4, {}), file(5), file(6, undefined, false)]), []);
  expect(JSON.parse(readFileSync(join(out, "index.json"), "utf8")).scans.map((s: { lost?: string[] }) => s.lost)).toEqual([undefined, undefined, undefined, ["picks"], ["counts"], undefined]);
});
