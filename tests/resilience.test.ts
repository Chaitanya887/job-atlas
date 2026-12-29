/** What the scanner does when a source answers badly. */
import { COUNTRIES } from "../shared/countries.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ADAPTERS, each } from "../scraper/adapters/index.ts";
import { resolveCompanies } from "../scraper/identity.ts";
import { findBoards, movedBoards, visit, wikidata } from "../scraper/sources/finder.ts";

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const answer = (f: (url: string) => unknown) => vi.stubGlobal("fetch", vi.fn(async (u: string) => { const v = f(String(u)); return v instanceof Response ? v : new Response(typeof v === "string" ? v : JSON.stringify(v), { headers: { "content-type": "text/html" } }); }));
const list = (ats: string, slug = "acme") => ADAPTERS[ats]!.list({ ats, slug, name: "", url: "" });
const quiet = () => vi.spyOn(console, "warn").mockImplementation(() => {});

describe("one malformed job", () => {
  it("is skipped and the others stay", async () => {
    const warn = quiet();
    answer(() => ({ jobs: [{ id: 1, title: "Dev", absolute_url: "https://x.co/1" }, null, { id: 3, title: "Dev", absolute_url: "https://x.co/3" }] }));
    expect((await list("greenhouse")).map((j) => j.id)).toEqual(["1", "3"]);
    answer(() => ({ jobs: [{ id: 1, jobTitle: "Dev", url: "https://x.co" }, { id: 2, jobTitle: null, url: "https://x.co" }], hasMore: false }));
    expect((await list("jobicy")).map((j) => j.id)).toEqual(["1"]);
    const p = (n: number, path: string) => ({ title: "Dev", externalPath: `/job/${path}/x_${n}`, locationsText: "2 Locations" });
    answer(() => ({ total: 2, jobPostings: [p(1, "100%-Remote"), p(2, "Berlin")] }));
    expect((await list("workday", "a|wd5|b")).map((j) => j.id)).toEqual(["2"]);
    expect(warn).toHaveBeenCalled();
  }, 30_000);
  it("is a failure when most are malformed, so the stored jobs are kept", () => {
    expect(() => each([null, null, { a: 1 }], (x) => x.a)).toThrow(/2 of 3 jobs unreadable/);
    expect(each([], (x) => x)).toEqual([]);
  });
});

describe("a list cut short is a failure", () => {
  const sr = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i, name: "Dev" }));
  it("on SmartRecruiters", async () => {
    answer((u) => ({ totalFound: 150, content: /offset=0/.test(u) ? sr(100) : [] }));
    await expect(list("smartrecruiters")).rejects.toThrow(/cut short/);
    answer((u) => ({ totalFound: 150, content: sr(/offset=0/.test(u) ? 100 : 50) }));
    expect(await list("smartrecruiters")).toHaveLength(150);
    answer(() => ({ totalFound: 0, content: [] }));
    expect(await list("smartrecruiters")).toEqual([]);
  });
  it("on 4dayweek.io", async () => {
    answer(() => ({ data: [] }));
    await expect(list("fourdayweek")).rejects.toThrow(/cut short/);
    answer(() => ({ data: [], has_more: true }));
    await expect(list("fourdayweek")).rejects.toThrow(/cut short/);
  }, 15_000);
});

describe("company finder", () => {
  const c = { name: "Acme", website: "https://acme.com", country: "NZ", from: "Wikidata" };
  const board = '<a href="https://jobs.lever.co/acme">Jobs</a>';
  it("reads a site without a robots file, but not one whose robots file can't be loaded", async () => {
    answer((u) => (/robots/.test(u) ? new Response("", { status: 404 }) : board));
    expect(await visit(c)).toMatchObject([{ ats: "lever", slug: "acme" }]);
    const asked: string[] = [];
    answer((u) => { asked.push(u); return /robots/.test(u) ? new Response("", { status: 503 }) : board; });
    await expect(visit(c)).rejects.toThrow("503");
    expect(asked).toHaveLength(1);
  });
  it("asks a site that was down again in a week, not in 90 days", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    answer((u) => (/down/.test(u) ? new Response("", { status: 503 }) : board));
    const today = new Date().toISOString().slice(0, 10);
    const { state } = await findBoards({ listed: today, countries: COUNTRIES.length, companies: [c, { ...c, website: "https://down.com" }], checked: {} }, [], {}, 10);
    expect(state.checked["acme.com"]).toBe(today);
    const age = Math.round((+new Date(today) - +new Date(state.checked["down.com"]!)) / 864e5);
    expect(age).toBe(83);
  });
  it("asks the company's own site when its board stopped working, even if visited before", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const asked: string[] = [];
    answer((u) => { asked.push(new URL(u).hostname); return /robots/.test(u) ? new Response("", { status: 404 }) : board; });
    const today = new Date().toISOString().slice(0, 10), b = (slug: string, more = {}) => ({ ats: "greenhouse", slug, name: "", url: "", fails: 2, ...more });
    const moved = movedBoards([b("gone-co"), b("fine", { fails: 1 }), b("known", { website: "https://known.org", lastOk: "2026-01-01" }), b("recent")]);
    expect(moved.map((m) => m.website)).toEqual(["https://known.org", "https://goneco.com", "https://recent.com"]);
    const { boards } = await findBoards({ listed: today, countries: COUNTRIES.length, companies: [], checked: { "known.org": "2026-01-01", "recent.com": today } }, [], {}, 9, 8, moved);
    expect(new Set(asked)).toEqual(new Set(["known.org", "goneco.com"]));
    expect(boards).toHaveLength(2);
  });
  it("lists the US last for a company in several countries, and leaves out countries not covered", async () => {
    const row = (n: number, cc: string) => ({ l: { value: "C" + n }, w: { value: `https://c${n}.com` }, cc: { value: cc } });
    answer(() => ({ results: { bindings: [...Array.from({ length: 1000 }, (_, i) => row(i + 10, "DE")), row(1, "US"), row(1, "NZ"), row(2, "BR")] } }));
    const all = await wikidata();
    expect(all.filter((x) => x.name === "C1").map((x) => x.country)).toEqual(["NZ", "US"]);
    expect(all.some((x) => x.name === "C2")).toBe(false);
  });
});

it("a website written without https:// does not stop the merge", () => { expect(resolveCompanies([{ name: "Acme", jobs: 1, website: "acme.com" }])("Acme").name).toBe("Acme"); });
