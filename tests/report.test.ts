import { describe, expect, it } from "vitest";
import type { ScanCounts, ScanEntry, ScanSource } from "../shared/scans.ts";
import { problems } from "../web/src/dashboard/model.ts";
import { changed, countries, headline, nextReport, numbers, todo, waiting } from "../web/src/report/report.ts";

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
    expect(answer(3, stop)).toMatchObject({ answer: "Yes", open: "scan", text: expect.stringContaining("start another scan") });
    expect(answer(1, stop, stop).text).toContain("failure number 2 in a row");
    expect(answer(3, { ...stop, saved: true })).toMatchObject({ answer: "Yes", open: "site" });
  });
  it("puts an overdue scan before everything else", () => { expect(answer(3, {}, {}, true)).toMatchObject({ answer: "Yes", open: "scan" }); expect(headline(scan(1), true).text).toBe("The daily scan is overdue"); });
  it("names the result", () => expect([scan(1), scan(1, flag), scan(1, { published: false, saved: true }), scan(1, { published: false })].map((s) => headline(s, false).tone)).toEqual(["good", "look", "bad", "bad"]));
});

describe("numbers", () => {
  it("compares with the scan before", () => expect(numbers(...after(1, { companies: 60 })).map((x) => [x.value, x.change])).toEqual([[1000, 100], [100, undefined], [5, undefined], [60, 10]]));
  it("leaves out what it doesn't know", () => { const s: ScanEntry = { id: "1", at: "2026-12-01T01:00:00Z", published: true, jobsAfter: 7 }; expect(numbers([s], s).map((x) => [x.value, x.change])).toEqual([[7, undefined], [undefined, undefined], [undefined, undefined], [undefined, undefined]]); expect(changed([s], s)).toEqual([]); expect(waiting([s], s)).toEqual([]); });
  it("compares with the last scan that reached the site", () => { const a = scan(1, { companies: 40 }), b = scan(2, { published: false, companies: 0 }), c = scan(3); expect(numbers([a, b, c], c)[3]!.change).toBe(10); });
});

describe("what changed", () => {
  it("mentions a quiet or busy day only when it is far from usual", () => {
    expect(changed(...after(5, { added: 61 }))).toEqual(["No country changed much."]);
    expect(changed(...after(5, { added: 59 }))[0]).toBe("Fewer new jobs than usual: 59, usually about 100. No site failed, so it was probably a quiet day for hiring.");
    expect(changed(...after(5, { added: 1300, sources: [src({ source: "lever", added: 2 }), src({ added: 900 })] }, { added: 640 }))[0]).toBe("More new jobs than usual: 1,300, usually about 640. Workable added the most (900).");
    expect(changed(...after(2, { added: 1 }))).toEqual(["No country changed much."]); // too few scans to know what is usual
  });
  it("doesn't blame a quiet day when a site failed", () => {
    expect(changed(...after(5, { added: 5, sources: [src({ read: 1, failed: 1 })] }))[0]).toBe("Fewer new jobs than usual: 5, usually about 100.");
    expect(changed(...after(5, { added: 5, missing: ["ashby"] }))[0]).not.toContain("quiet");
  });
  it("lists the countries that moved most, with who added the jobs there", () => {
    const counts = { changes: true, hiring: { a: { name: "Acme", jobs: { ZA: 9 } }, b: { name: "Bolt", jobs: { "CA+ZA": 12 } } } } as unknown as ScanCounts;
    const was = { CA: [1000], SE: [1000], US: [30000], DE: [100] } as ScanEntry["places"], now = { CA: [1100], ZA: [60], SE: [950], US: [30200], DE: [119] } as ScanEntry["places"];
    expect(changed(...after(1, { places: now }, { places: was }), counts)).toEqual(["Canada +100, to 1,100. Most new jobs: Bolt 12.", "South Africa is new, with 60 jobs. Most new jobs: Bolt 12, Acme 9.", "Sweden −50, to 950."]);
  });
  it("names at most three that grew", () => { const p = (x: number) => Object.fromEntries(["CA", "ZA", "SE", "DE", "FR"].map((c) => [c, [x]])) as unknown as ScanEntry["places"]; expect(changed(...after(1, { places: p(200) }, { places: p(100) }))).toHaveLength(3); });
});

describe("every country", () => {
  const places = { DE: [500, 4, 1], "DE+US": [100, 2, 0], US: [400, 0, 0], FR: [9, 0, 0], RM: [7, 1, 0] } as ScanEntry["places"];
  it("lists them all, counts a shared job in each, and says how many changed", () => {
    const x = countries(...after(1, { places }, { places: { ...places, QA: [3] } as ScanEntry["places"] }));
    expect(Object.fromEntries(x.rows.map((r) => [r.cc, [r.jobs, r.added, r.removed]]))).toEqual({ DE: [600, 6, 1], US: [500, 2, 0], FR: [9, 0, 0], RM: [7, 1, 0], QA: [0, 0, 0] });
    expect([x.moved, x.all]).toEqual([2, 4]); // jobs that name no country aren't a country
  });
  it("says so when changes weren't recorded", () => { const s = scan(1, { places, changes: false }), x = countries([s], s); expect(x.moved).toBeUndefined(); expect(x.rows[0]!.added).toBeUndefined(); });
});

describe("still catching up", () => {
  const queue = (...missed: number[]) => { const all = missed.map((m, i) => scan(i + 1, { sources: [src({ missed: m })] })); return waiting(all, all.at(-1)!); };
  it("says how long it will take", () => {
    expect(queue(2528, 2508, 2077, 1639, 1270, 925)).toEqual(["Workable: 925 pages waiting, down from 1,270. About 3 more days at this pace."]);
    expect(queue(100, 50, 10)).toEqual(["Workable: 10 pages waiting, down from 50. About 1 more day at this pace."]);
    expect(queue(1000, 999)).toEqual(["Workable: 999 pages waiting, down from 1,000. More than a month at this pace."]);
  });
  it("says when it stalls, starts or ends", () => {
    expect(queue(50, 50)[0]).toContain("the same as last time. It isn't shrinking"); expect(queue(50, 60)[0]).toContain("up from 50. It isn't shrinking");
    expect(queue(10, 50, 40)).toEqual(["Workable: 40 pages waiting, down from 50."]); // slower overall than it looks, so no promise
    expect(queue(0, 5)[0]).toContain("stay in line"); expect(queue(5)[0]).toContain("stay in line"); expect(queue(5, 0)[0]).toContain("done"); expect(queue(0, 0)).toEqual([]);
  });
  it("doesn't compare with a full scan", () => { const a = scan(1, { full: true, sources: [src({ missed: 9000 })] }), b = scan(2, { sources: [src({ missed: 10 })] }); expect(waiting([a, b], b)[0]).toBe("Workable: 10 pages waiting. They stay in line for the next scans."); });
});

describe("the next report", () => {
  const s = scan(10), at = (t: string) => { const x = nextReport([s], s, Date.parse(t)); return [x.at.toISOString().slice(5, 16), x.state]; };
  it("knows whether today's scan is still to come, running or late", () => {
    expect(at("2026-12-10T05:00:00Z")).toEqual(["12-11T01:34", "later"]); expect(at("2026-12-11T00:10:00Z")).toEqual(["12-11T01:34", "later"]);
    expect(at("2026-12-11T00:45:00Z")).toEqual(["12-11T01:34", "running"]); expect(at("2026-12-11T03:00:00Z")).toEqual(["12-11T01:34", "slow"]);
  });
});

it("names a list that couldn't be refreshed once", () => { const s = scan(1, { reasons: [{ key: "step:UK register", text: "UK register couldn't be refreshed" }], prepare: [{ name: "UK register", ok: false, seconds: 1 }] }); expect(problems([s], s, (x) => x)).toHaveLength(1); });
