import { describe, expect, it } from "vitest";
import { buildCompanies, checkDrop, distrustEmptyFeeds, FEED_HAD_JOBS, mergeJobs, quietCompanies, unreadCompanies, SponsorIndex, updateBoards } from "../scraper/pipeline.ts";
import type { ShardResult, Sponsors } from "../scraper/store.ts";
import type { Job } from "../shared/types.ts";

const job = (id: string, over: Partial<Job> = {}): Job => ({ id, title: "Engineer " + id, board: "lever:acme", company: "Acme", places: [{ cc: "GB", name: "London" }], role: "software", seniority: "mid", remote: false, firstSeen: "2026-12-01", lastSeen: "2026-12-23", url: "https://x.co/" + id, visa: { s: "unknown" }, ad: { s: "unknown" }, tech: [], read: true, ...over });
const res = (key: string, ok: boolean, jobs: Job[] = []): ShardResult => ({ key, ok, total: jobs.length, jobs });
const T = "2026-12-24";

describe("merge", () => {
  it("removes a job only when its board loaded without it", () => {
    expect(mergeJobs([job("a"), job("b")], [res("lever:acme", true, [job("b")])], T).map((j) => j.id)).toEqual(["b"]);
  });
  it("keeps and flags jobs when the board failed, then drops them after a week", () => {
    const kept = mergeJobs([job("a")], [res("lever:acme", false)], T);
    expect(kept).toHaveLength(1); expect(kept[0]!.stale).toBe(true);
    expect(mergeJobs([job("a", { lastSeen: "2026-12-10" })], [res("lever:acme", false)], T)).toHaveLength(0);
  });
  it("keeps jobs from boards that were not due, without flagging them", () => {
    expect(mergeJobs([job("a")], [], T)[0]!.stale).toBeUndefined();
  });
  it("merges the same job from a feed and a company board, keeping the company's", () => {
    const direct = job("a", { title: "Dev (m/f/d)", board: "lever:acme" }), feed = job("b", { title: "Dev", board: "arbeitnow:feed", places: [{ cc: "GB", name: "" }], company: "Acme Ltd" });
    expect(mergeJobs([], [res("arbeitnow:feed", true, [feed]), res("lever:acme", true, [direct])], T).map((j) => j.id)).toEqual(["a"]);
  });
  it("keeps the same title in two cities", () => {
    expect(mergeJobs([], [res("lever:acme", true, [job("a", { title: "Dev" }), job("b", { title: "Dev", places: [{ cc: "GB", name: "Leeds" }] })])], T)).toHaveLength(2);
  });
  it("refuses to publish after a sudden drop", () => {
    expect(() => checkDrop(1000, 500)).toThrow(/refusing/);
    expect(() => checkDrop(1000, 700)).not.toThrow();
    expect(() => checkDrop(1000, 10, true)).not.toThrow();
  });
  it("counts failures and resets them on success", () => {
    const b = { ats: "lever", slug: "acme", name: "", url: "", fails: 2 };
    expect(updateBoards([b], [res("lever:acme", false)], [], T)[0]!.fails).toBe(3);
    expect(updateBoards([b], [res("lever:acme", true, [job("a")])], [job("a")], T)[0]).toMatchObject({ relevant: true, lastOk: T });
  });
});

const sponsors: Sponsors = { GB: { source: "UK", url: "", fetched: T, names: ["acme", "monzo bank", "spotify uk", ...Array.from({ length: 9 }, (_, i) => `spring ${i}`), "spring"] } };
describe("sponsors", () => {
  const ix = new SponsorIndex(sponsors, [{ name: "Mercari, Inc.", country: "JP", source: "Japan Dev company profile", url: "", certain: true }]);
  const label = (over: Partial<Job>) => ix.label(job("x", over)).s;
  it("needs the register of the job's own country", () => {
    expect(label({})).toBe("sponsor");
    expect(label({ places: [{ cc: "DE", name: "" }] })).toBe("unknown");
    expect(label({ company: "Mercari", places: [{ cc: "JP", name: "" }] })).toBe("sponsor");
  });
  it("marks loose and vague names as only possible", () => {
    expect(label({ company: "Spotify" })).toBe("possible");
    expect(label({ company: "Spring" })).toBe("possible");
    expect(label({ company: "Nobody" })).toBe("unknown");
  });
  it("lets the ad win", () => {
    expect(label({ ad: { s: "none", e: "no" } })).toBe("none");
    expect(label({ ad: { s: "stated", e: "yes" }, company: "Nobody" })).toBe("stated");
  });
  it("does not call famous or refusing companies hidden gems", () => {
    const mk = (company: string, s: "stated" | "none") => ["1", "2", "3"].map((i) => job(company + i, { company, visa: { s }, ad: { s } }));
    const js = [...mk("Acme", "stated"), ...mk("Google", "stated"), ...mk("Nope", "none")];
    const by = Object.fromEntries(buildCompanies(js, [], ix, [], [], ["Google"], T).map((c) => [c.name, c.gem]));
    expect(by.Acme).toBeGreaterThan(0); expect(by.Google).toBe(0); expect(by.Nope).toBe(0);
  });
});

describe("companies with nothing open", () => {
  const board = (slug: string, name = "", more = {}) => ({ ats: "lever", slug, name, url: `https://jobs.lever.co/${slug}`, lastOk: T, ...more });
  const sponsors: Sponsors = { GB: { source: "UK", url: "https://x.co", names: ["quiet robotics", "guessed works"], fetched: T } };
  it("are listed once, without closed boards or companies that are hiring", () => {
    const js = [job("a", { company: "Back Market", board: "lever:bm" })], ix = new SponsorIndex(sponsors, []);
    const cs = quietCompanies(js, [board("guessed-works"), board("bm"), board("backmarket"), board("q", "Quiet Robotics"), board("quiet-robotics"), board("gone", "Gone", { fails: 3 }), board("never", "Never", { lastOk: undefined })], buildCompanies(js, [], ix, [], [], [], T), ix);
    expect(cs.map((c) => c.name.toLowerCase())).toEqual(["quiet robotics", "guessed works"]);
    // A name guessed from an address is weaker proof.
    expect(cs.map((c) => c.evidence[0]!.certain)).toEqual([true, false]);
  });
});

it("companies we can't read are listed with a link, unless they are here already", () => {
  const js = [job("a", { company: "Acme" })], ix = new SponsorIndex({}, []), site = (name: string, website: string, careers?: string) => ({ name, website, careers });
  const cs = unreadCompanies(js, [{ id: "globex", name: "Globex", website: "https://www.globex.com" }], [site("Big Co", "https://big.com", "https://jobs.big.com"), site("Big Co", "https://big.org"), site("Acme Ltd", "https://acme.com"), site("Globex Labs", "https://globex.com"), site("Bad", "no address")], ix);
  expect(cs).toMatchObject([{ name: "Big Co", careers: "https://jobs.big.com", unread: true }]);
});

describe("US jobs", () => {
  const us = { cc: "US", name: "Austin" };
  const jobs = [job("a"), job("b", { places: [us] }), job("c", { company: "Yank", board: "lever:yank", places: [us] })];
  const register: Sponsors = { US: { source: "H-1B 2023", url: "https://x.co", names: ["yank"], fetched: T } };
  it("count like any others", () => {
    const cs = buildCompanies(jobs, [], new SponsorIndex({}, []), [], [], [], T);
    expect(cs.find((c) => c.id === "acme")).toMatchObject({ open: 2, countries: ["GB", "US"] });
    expect(cs.find((c) => c.id === "yank")).toMatchObject({ open: 1, countries: ["US"] });
  });
  it("show earlier approvals as past, never as a known sponsor", () => {
    const v = new SponsorIndex(register, []).label(jobs[2]!);
    expect(v).toEqual({ s: "past", e: "H-1B 2023" });
  });
});

describe("a feed that only shows its newest jobs", () => {
  const key = "tokyodev:feed", tk = (id: string, posted: string, over: Partial<Job> = {}) => job(id, { board: key, posted, ...over });
  const ids = (prev: Job[], ...r: ShardResult[]) => mergeJobs(prev, r, T).map((j) => j.id).sort();
  it("keeps a job that was pushed off the end, for 60 days", () => {
    expect(ids([tk("old", "2026-12-01", { lastSeen: "2026-12-05" }), tk("ancient", "2026-10-20")], res(key, true, [tk("new", "2026-12-20")]))).toEqual(["new", "old"]);
  });
  it("drops a job whose page says it was removed", () => {
    expect(ids([tk("old", "2026-12-01"), tk("closed", "2026-12-01")], { ...res(key, true, [tk("new", "2026-12-20")]), gone: ["closed"] })).toEqual(["new", "old"]);
  });
  it("drops a job that was taken down", () => { expect(ids([tk("gone", "2026-12-22")], res(key, true, [tk("a", "2026-12-20"), tk("b", "2026-12-23")]))).toEqual(["a", "b"]); });
  it("keeps everything when it didn't load", () => { expect(ids([tk("a", "2026-12-01", { lastSeen: "2026-12-02" })], res(key, false))).toEqual(["a"]); expect(ids([tk("a", "2026-12-01", { lastSeen: "2026-12-02" })])).toEqual(["a"]); });
});

describe("a feed that suddenly has no jobs", () => {
  const many = (n: number, board: string) => Array.from({ length: n }, (_, i) => job(`${board}${i}`, { board }));
  const after = (n: number, board: string) => { const prev = many(n, board); return mergeJobs(prev, distrustEmptyFeeds(prev, [res(board, true)]), T).length; };
  it("keeps its jobs when it had many", () => { expect(after(FEED_HAD_JOBS, "jobicy:feed")).toBe(FEED_HAD_JOBS); });
  it("is believed when it had few, and company boards always are", () => { expect(after(FEED_HAD_JOBS - 1, "jobicy:feed")).toBe(0); expect(after(50, "lever:acme")).toBe(0); });
});
