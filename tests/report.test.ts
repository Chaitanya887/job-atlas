import { describe, expect, it } from "vitest";
import type { ScanCounts, ScanEntry, ScanSource } from "../shared/scans.ts";
import { problems } from "../web/src/dashboard/model.ts";
import { ages, countries, headline, nextReport, numbers, offers, summary, todo, usual, waiting } from "../web/src/report/report.ts";

const src = (over: Partial<ScanSource> = {}): ScanSource => ({ source: "workable", due: 100, read: 100, failed: 0, missed: 0, found: 1, siteBefore: 1, siteAfter: 1, added: 9, minutes: 1, finished: true, errors: [], ...over });
const scan = (day: number, over: Partial<ScanEntry> = {}): ScanEntry => ({ id: `${day}`, at: `2026-12-${String(day).padStart(2, "0")}T01:34:00.000Z`, start: `2026-12-${String(day).padStart(2, "0")}T00:30:00.000Z`, published: true, jobsBefore: 900, jobsAfter: 1000, added: 100, removed: 5, companies: 50, changes: true, places: { DE: [500], US: [400], "DE+US": [100] }, sources: [src()], reasons: [], ...over });
const flag = { reasons: [{ key: "total", text: "All jobs fell." }] };
/** Scans on the days before, then this one. */
const after = (n: number, last: Partial<ScanEntry>, each: Partial<ScanEntry> = {}): [ScanEntry[], ScanEntry] => { const list = Array.from({ length: n }, (_, i) => scan(i + 1, each)); const s = scan(n + 1, last); return [[...list, s], s]; };

describe("what to do", () => {
  const answer = (n: number, last: Partial<ScanEntry>, each: Partial<ScanEntry> = {}, late = false) => todo(...after(n, last, each), late);
  it("says no when nothing was flagged, even if a few pages didn't load", () => {
    expect(answer(3, {}).answer).toBe("No");
    expect(answer(3, { sources: [src({ missed: 50, failed: 5, errors: [{ error: "slow (HTTP 429)", count: 5, examples: [] }] })] }).answer).toBe("No");
  });
  it("waits with a new problem, and asks for a fix on the third day", () => {
    expect(answer(3, flag).answer).toBe("Not yet");
    const [all, s] = after(1, flag, flag); expect(todo(all, s, false).answer).toBe("Not yet");
    const third = answer(2, flag, flag); expect(third.answer).toBe("Yes"); expect(third.text).toContain("3 scans in a row"); expect(third.text).toContain("All jobs fell.");
  });
  it("also counts numbers that don't add up", () => expect(answer(3, { checks: ["1 isn't 2."] }).answer).toBe("Not yet"));
  it("sends you to the right page when nothing was published", () => {
    const stop = { published: false, reasons: [{ key: "stopped", text: "Nothing new was published: x" }] };
    expect(answer(3, stop)).toMatchObject({ answer: "Not yet", text: expect.stringContaining("once more by itself") });
    const [all, s] = after(3, stop), again = { ...s, id: "again", at: s.at.replace("T01", "T03") }; expect(todo([...all, again], again, false)).toMatchObject({ answer: "Yes", open: "scan" });
  });
  it("doesn't say the website is behind when it was published at the second try", () => {
    const [all, s] = after(3, { published: false, saved: true, reasons: [{ key: "stopped", text: "The new data was saved, but the website wasn't updated: this step failed: deploy" }] });
    expect(todo(all, s, false).answer).toBe("No"); expect(headline(s, false)).toEqual({ tone: "good", text: "The scan went well, but was published a little late" });
    expect(problems(all, s, (x) => x)).toMatchObject([{ level: 2, help: "Cause: this step failed: deploy" }]); expect(summary(s)).toContain("the website now lists 1,000");
  });
  it("never says all is well when a part is missing", () => { const [all, s] = after(3, { lost: ["picks"] }); expect(headline(s, false).tone).toBe("look"); expect(todo(all, s, false).answer).toBe("Not yet"); expect(problems(all, s, (x) => x)[0]!.text).toContain("couldn't be made"); });
  it("puts an overdue scan before everything else", () => { expect(answer(3, {}, {}, true)).toMatchObject({ answer: "Yes", open: "scan" }); expect(headline(scan(1), true).text).toBe("The daily scan is overdue"); });
  it("names the result", () => expect([scan(1), scan(1, flag), scan(1, { published: false, saved: true }), scan(1, { published: false })].map((s) => headline(s, false).tone)).toEqual(["good", "look", "good", "bad"]));
});

describe("numbers", () => {
  const values = (x: ReturnType<typeof numbers>) => x.map((y) => [y.value, y.change]);
  it("compares with the scan before", () => expect(values(numbers(...after(1, {}), 60, 50))).toEqual([[1000, 100], [100, undefined], [5, undefined], [60, 10]]));
  it("leaves out what it doesn't know", () => { const s: ScanEntry = { id: "1", at: "2026-12-01T01:00:00Z", published: true, jobsAfter: 7 }; expect(values(numbers([s], s))).toEqual([[7, undefined], [undefined, undefined], [undefined, undefined], [undefined, undefined]]); expect(usual([s], s)).toBeUndefined(); expect(waiting([s], s)).toEqual([]); expect(summary(s)).toBe("The website now lists 7 tech jobs."); expect(ages()).toBeUndefined(); expect(offers()).toBeUndefined(); });
  it("sums the scan up in plain words", () => {
    const s = scan(1, { sources: [src({ read: 90, failed: 5 }), src({ source: "deel", due: 2, read: 2, failed: 2 })] });
    expect(summary(s, 40)).toBe("This scan read 85 hiring pages on 1 job site. It added 100 jobs and removed 5, so the website now lists 1,000 tech jobs at 40 companies.");
    expect(summary({ ...s, published: false })).toContain("Nothing new reached the website");
  });
});

describe("the added jobs", () => {
  it("says how they compare with other days", () => {
    expect(usual(...after(5, { added: 61 }))).toBe("About as many as usual: a typical scan adds about 100.");
    expect(usual(...after(5, { added: 59 }))).toBe("Fewer than usual: a typical scan adds about 100. No job site failed.");
    expect(usual(...after(5, { added: 1300 }, { added: 640 }))).toBe("More than usual: a typical scan adds about 640.");
    expect(usual(...after(2, { added: 1 }))).toBeUndefined(); // too few scans to know
  });
  it("doesn't say no site failed when one did", () => {
    for (const bad of [{ sources: [src({ read: 1, failed: 1 })] }, { missing: ["ashby"] }]) expect(usual(...after(5, { added: 5, ...bad }))).toBe("Fewer than usual: a typical scan adds about 100.");
  });
  it("shows when they were posted and what they offer, counting only added jobs", () => {
    const c = { changes: true, ages: { week: 3, month: 0, quarter: 1, older: 2, undated: 0 }, places: { DE: { all: [9, 5], lang: { english: [8, 4], needed: [1, 1] }, visa: { stated: [3, 1], none: [6, 4] } }, RM: { all: [2, 1], lang: { plus: [2, 1] }, remote: { india: [2, 1] } } } } as unknown as ScanCounts;
    expect(ages(c)!.map((x) => x.jobs)).toEqual([3, 0, 1, 2]); expect(offers(c)!.map((x) => x.jobs)).toEqual([5, 1, 1]);
  });
});

describe("every country", () => {
  const places = { DE: [500, 4, 1], "DE+US": [100, 2, 0], US: [400, 0, 0], FR: [9, 0, 0], RM: [7, 1, 0] } as ScanEntry["places"];
  it("lists them all, counts a shared job in each, and says how many changed", () => {
    const x = countries(...after(1, { places }, { places: { ...places, QA: [3] } as ScanEntry["places"] }));
    expect(Object.fromEntries(x.rows.map((r) => [r.cc, [r.jobs, r.added, r.removed]]))).toEqual({ DE: [600, 6, 1], US: [500, 2, 0], FR: [9, 0, 0], RM: [7, 1, 0], QA: [0, 0, 0] });
    expect([x.moved, x.all]).toEqual([2, 4]); // jobs that name no country aren't a country
  });
  it("names who added most in a country, also through a job shared with another", () => {
    const counts = { changes: true, hiring: { a: { name: "Acme", jobs: { US: 1 } }, b: { name: "Bolt", jobs: { "DE+US": 2 } } } } as unknown as ScanCounts, s = scan(1, { places });
    expect(countries([s], s, counts).rows.find((r) => r.cc === "US")!.top).toEqual(["Bolt (2)", "Acme (1)"]); expect(countries([s], s, counts).rows.find((r) => r.cc === "FR")!.top).toBeUndefined();
  });
  it("says so when changes weren't recorded", () => { const s = scan(1, { places, changes: false }), x = countries([s], s); expect(x.moved).toBeUndefined(); expect(x.rows[0]!.added).toBeUndefined(); });
});

describe("still catching up", () => {
  const queue = (...missed: number[]) => { const all = missed.map((m, i) => scan(i + 1, { sources: [src({ missed: m })] })); return waiting(all, all.at(-1)!); };
  it("says how long it will take", () => {
    expect(queue(2528, 2508, 2077, 1639, 1270, 925)).toEqual(["Workable: 925 pages still to read, down from 1,270. About 3 more days at this pace."]);
    expect(queue(100, 50, 10)).toEqual(["Workable: 10 pages still to read, down from 50. About 1 more day at this pace."]);
    expect(queue(1000, 999)).toEqual(["Workable: 999 pages still to read, down from 1,000. More than a month at this pace."]);
  });
  it("says when it stalls, starts or ends", () => {
    expect(queue(50, 50)[0]).toContain("the same as last time. It isn't shrinking"); expect(queue(50, 60)[0]).toContain("up from 50. It isn't shrinking");
    expect(queue(10, 50, 40)).toEqual(["Workable: 40 pages still to read, down from 50."]); // slower overall than it looks, so no promise
    expect(queue(0, 5)[0]).toContain("stay in line"); expect(queue(5)[0]).toContain("stay in line"); expect(queue(5, 0)[0]).toContain("done"); expect(queue(0, 0)).toEqual([]);
  });
  it("doesn't compare with a full scan", () => { const a = scan(1, { full: true, sources: [src({ missed: 9000 })] }), b = scan(2, { sources: [src({ missed: 10 })] }); expect(waiting([a, b], b)[0]).toBe("Workable: 10 pages still to read. They stay in line for the next scans."); });
});

describe("the next report", () => {
  const s = scan(10), at = (t: string) => { const x = nextReport([s], s, Date.parse(t)); return [x.at.toISOString().slice(5, 16), x.state]; };
  it("knows whether today's scan is still to come, running or late", () => {
    expect(at("2026-12-10T05:00:00Z")).toEqual(["12-11T01:34", "later"]); expect(at("2026-12-11T00:10:00Z")).toEqual(["12-11T01:34", "later"]);
    expect(at("2026-12-11T00:45:00Z")).toEqual(["12-11T01:34", "running"]); expect(at("2026-12-11T03:00:00Z")).toEqual(["12-11T01:34", "slow"]);
  });
});

it("names a list that couldn't be refreshed once", () => { const s = scan(1, { reasons: [{ key: "step:UK register", text: "UK register couldn't be refreshed" }], prepare: [{ name: "UK register", ok: false, seconds: 1 }] }); expect(problems([s], s, (x) => x)).toHaveLength(1); });
