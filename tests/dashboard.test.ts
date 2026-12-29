import { describe, expect, it } from "vitest";
import type { ScanEntry, ScanSource } from "../shared/scans.ts";
import { causeOf, causes, daily, dayState, nextScan, problems, resultOf, rise, siteState, stateOf, ticks, usable } from "../web/src/dashboard/model.ts";

const src = (over: Partial<ScanSource> = {}): ScanSource => ({ source: "lever", due: 100, read: 100, failed: 0, missed: 0, found: 1, siteBefore: 1, siteAfter: 1, minutes: 1, finished: true, errors: [], ...over });
const err = (error: string, count: number) => ({ error, count, examples: [] });
const scan = (day: number, over: Partial<ScanEntry> = {}): ScanEntry => ({ id: `${day}`, at: `2026-12-${String(day).padStart(2, "0")}T01:34:00.000Z`, published: true, jobsAfter: 100 + day, added: 10, removed: 5, changes: true, places: { DE: [60, 4, 1], "DE+US": [10, 1, 0], US: [30, 5, 4] }, sources: [src()], reasons: [], ...over });
const none = new Set<string>(), de = new Set(["DE"]);

describe("jobs per day", () => {
  it("keeps days without a scan as gaps", () => {
    const d = daily([scan(1), scan(3)], scan(3), 30, none);
    expect(d.map((x) => [x.day.slice(-2), x.total, x.added])).toEqual([["01", 101, 10], ["02", undefined, undefined], ["03", 103, 10]]);
  });
  it("adds up two scans in one day, uses the last total, and says when one didn't record its changes", () => {
    const a = scan(5), b = scan(5, { id: "b", at: "2026-12-05T10:00:00.000Z", jobsAfter: 200 }), c = scan(5, { id: "c", at: "2026-12-05T12:00:00.000Z", jobsAfter: 210, added: undefined, removed: undefined, places: undefined });
    expect(daily([a, b], b, 7, none)).toEqual([{ day: "2026-12-05", total: 200, added: 20, removed: 10 }]);
    expect(daily([a, b, c], c, 7, none)).toEqual([{ day: "2026-12-05", total: 210, added: 20, removed: 10, partial: true }]);
    expect(daily([a, b, c], c, 7, de)[0]).toMatchObject({ total: 70, added: 10, partial: true });
  });
  it("counts a chosen country, and leaves out scans that published nothing", () => {
    expect(daily([scan(1), scan(2, { published: false, jobsAfter: 0 })], scan(2), 7, de).map((x) => x.total)).toEqual([70, undefined]);
    expect(daily([scan(1), scan(9)], scan(9), 7, none)).toHaveLength(7);
  });
  it("shows nothing rather than zero when a number is unknown", () => {
    expect(daily([scan(1, { changes: false, added: undefined, removed: undefined })], scan(1), 7, de)[0]).toEqual({ day: "2026-12-01", total: 70 });
    expect(rise([{ day: "x" }])).toBeUndefined();
  });
});

describe("how a scan went", () => {
  it("names the result", () => {
    expect([scan(1), scan(1, { reasons: [{ key: "x", text: "" }] }), scan(1, { checks: ["x"] }), scan(1, { published: false, saved: true }), scan(1, { published: false })].map(resultOf)).toEqual(["ok", "look", "look", "site", "none"]);
  });
  it("doesn't call a site broken because some companies closed their pages", () => {
    expect(stateOf(src({ failed: 60, errors: [err("Page not found (HTTP 404)", 60)] }))).toBe("ok");
    expect(stateOf(src({ failed: 1, errors: [err("The site asked us to slow down (HTTP 429)", 1)] }))).toBe("part");
    expect(stateOf(src({ read: 900, failed: 1, errors: [err("The site asked us to slow down (HTTP 429)", 1)] }))).toBe("ok");
    expect(stateOf(src({ missed: 3 }))).toBe("part");
    expect(stateOf(src({ read: 2, failed: 2, errors: [err("x (HTTP 503)", 2)] }))).toBe("fail");
    expect(stateOf(src({ finished: false }))).toBe("fail");
    expect(siteState(scan(1, { missing: ["ashby"] }), "ashby")).toBe("fail");
    expect(siteState(scan(1), "nothing")).toBe("none");
  });
  it("shows the worst scan of a day", () => { expect(dayState([scan(1), scan(1, { sources: [src({ missed: 1 })] })], "lever")).toBe("part"); expect(dayState([], "lever")).toBe("none"); });
  it("groups causes", () => {
    expect(["The account is closed or its page is private", "HTTP 404", "HTTP 429", "HTTP 403", "HTTP 503", "The answer had a new format", "The site took too long to answer", "Couldn't connect to the site", "odd"].map(causeOf)).toEqual(["gone", "gone", "slow", "refused", "fault", "format", "timeout", "connect", "other"]);
    expect(causes(scan(1, { sources: [src({ errors: [err("HTTP 404", 2)] }), src({ errors: [err("HTTP 410", 3)] })] }))).toEqual({ gone: 5 });
  });
  it("lists problems worst first, once each, and for how long", () => {
    const slow = src({ source: "workday", failed: 5, errors: [err("slow (HTTP 429)", 5)] }), bad = src({ source: "deel", read: 2, failed: 2, errors: [err("fault (HTTP 503)", 2)] });
    const today = scan(6, { sources: [slow, bad, src({ failed: 90, errors: [err("HTTP 404", 90)] })], reasons: [{ key: "source:deel", text: "Deel: 2 of 2 boards didn't load." }], checks: ["10 isn't 11."], prepare: [{ name: "UK register", ok: false, seconds: 1, error: "HTTP 503" }] });
    const list = problems([1, 2, 3, 4, 5].map((d) => scan(d, { sources: [slow] })).concat(today), today, (s) => s);
    expect(list.map((p) => [p.level, p.n])).toEqual([[0, 1], [0, 1], [2, 6], [2, 1]]);
    expect(list[2]).toMatchObject({ site: "workday", since: "2026-12-01", help: expect.stringContaining("keeps happening") });
    expect(problems([scan(1)], scan(1), (s) => s)).toEqual([]);
  });
  it("knows when the next scan starts", () => {
    expect(nextScan(Date.parse("2026-12-29T00:10:00Z")).toISOString()).toBe("2026-12-29T00:30:00.000Z");
    expect(nextScan(Date.parse("2026-12-31T05:00:00Z")).toISOString()).toBe("2027-01-01T00:30:00.000Z");
  });
});
it("keeps what is usable of a damaged entry", () => {
  expect(usable([scan(1, { sources: "x" as never, places: null as never }), { at: "x" } as never, null as never, scan(2, { sources: [src(), { source: "a" } as never] })]).map((s) => [s.id, s.sources?.length, !!s.places])).toEqual([["1", undefined, false], ["2", 1, true]]);
});
it("puts round numbers on the axis, also for a flat line", () => {
  for (const [lo, hi] of [[68_959, 71_301], [-1134, 3239], [5, 5], [0, 0], [0, 3], [850, 876]] as const) {
    const t = ticks(lo, hi); expect(t[0]!).toBeLessThanOrEqual(lo); expect(t.at(-1)!).toBeGreaterThanOrEqual(hi); expect(t.length).toBeGreaterThan(1); expect(t.length).toBeLessThan(9); expect(t.every(Number.isInteger)).toBe(true);
  }
});
