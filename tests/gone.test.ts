import { afterEach, describe, expect, it, vi } from "vitest";
import type { Job } from "../shared/types.ts";
import { dueForCheck, findGone } from "../scraper/gone.ts";

const job = (id: string, posted = "2026-12-10") => ({ id, posted, firstSeen: posted, url: `https://example.com/${id}` }) as Job;
const answer = (status: (url: string) => number) => { const f = vi.fn(async (url: string, _init?: RequestInit) => new Response(null, { status: status(url) })); vi.stubGlobal("fetch", f); return f; };
afterEach(() => vi.unstubAllGlobals());

describe("jobs that left a feed", () => {
  it("are each checked once in three days", () => {
    const jobs = Array.from({ length: 60 }, (_, i) => job(`j${i}`));
    const days = ["2026-12-20", "2026-12-21", "2026-12-22"].map((d) => dueForCheck(jobs, [], 30, d).map((j) => j.id));
    expect(days.flat().sort()).toEqual(jobs.map((j) => j.id).sort());
    expect(Math.max(...days.map((d) => d.length))).toBeLessThan(35);
  });
  it("aren't checked while the feed lists them, or once they are too old to show", () => {
    const all = (jobs: Job[], feed: Job[]) => ["2026-12-20", "2026-12-21", "2026-12-22"].flatMap((d) => dueForCheck(jobs, feed, 30, d));
    expect(all([job("a")], [job("a")])).toEqual([]);
    expect(all([job("a", "2026-11-01")], [])).toEqual([]);
  });
  it("are gone only when the page says so", async () => {
    const f = answer((u) => (u.endsWith("removed") ? 410 : u.endsWith("missing") ? 404 : u.endsWith("refused") ? 403 : 200));
    expect(await findGone([job("open"), job("removed"), job("missing"), job("refused")], Date.now() + 9e5, 0)).toEqual(["removed", "missing"]);
    expect(f.mock.calls.every(([, init]) => init?.method === "HEAD")).toBe(true);
  });
  it("aren't asked about any more after five problems, or when time is up", async () => {
    const f = answer(() => 403), jobs = Array.from({ length: 20 }, (_, i) => job(`j${i}`));
    expect(await findGone(jobs, Date.now() + 9e5, 0)).toEqual([]);
    expect(f).toHaveBeenCalledTimes(5);
    await findGone(jobs, Date.now() - 1, 0);
    expect(f).toHaveBeenCalledTimes(5);
  });
});
