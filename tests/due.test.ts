import { describe, expect, it } from "vitest";
import { due, inOrder } from "../scraper/due.ts";
import type { Board } from "../shared/types.ts";

const DAY = 20_800, iso = (d: number) => new Date(d * 864e5).toISOString().slice(0, 10);
const board = (slug: string, over: Partial<Board> = {}): Board => ({ ats: "workable", slug, name: "", url: "", relevant: true, lastOk: iso(DAY - 1), ...over }) as Board;
const many = (n: number, over: Partial<Board> = {}) => Array.from({ length: n }, (_, i) => board("b" + i, over));

describe("which boards are read", () => {
  it("reads other systems' boards with jobs every day", () => {
    expect(many(50, { ats: "lever" }).every((b) => due(b, DAY))).toBe(true);
  });
  it("reads Workable boards with jobs every third day, about a third of them a day", () => {
    const last = new Map(many(300).map((b) => [b.slug, [] as number[]]));
    let boards = many(300);
    for (let d = DAY; d < DAY + 12; d++) {
      const now = boards.filter((b) => due(b, d));
      expect(now.length).toBeGreaterThan(70); expect(now.length).toBeLessThan(130);
      for (const b of now) last.get(b.slug)!.push(d);
      boards = boards.map((b) => (now.includes(b) ? { ...b, lastOk: iso(d) } : b));
    }
    for (const days of last.values()) for (let i = 1; i < days.length; i++) expect(days[i]! - days[i - 1]!).toBe(3);
  });
  it("tries one that missed its turn every day until it loads", () => {
    const missed = many(30, { lastOk: iso(DAY - 3), fails: 1 });
    for (const d of [DAY, DAY + 1, DAY + 2]) expect(missed.every((b) => due(b, d))).toBe(true);
  });
  it("reads never-read boards now, quiet ones weekly and dead ones monthly", () => {
    const days = (b: Board, n: number) => Array.from({ length: n }, (_, i) => due(b, DAY + i)).filter(Boolean).length;
    expect(due(board("x", { relevant: false, lastOk: undefined }), DAY)).toBe(true);
    expect(days(board("x", { relevant: false }), 28)).toBe(4);
    expect(days(board("x", { relevant: false, fails: 3 }), 28)).toBe(1);
    expect(days(board("x", { fails: 10 }), 28)).toBe(1);
  });
});

describe("the reading order", () => {
  it("puts boards with jobs first, the longest unread at the front", () => {
    const order = inOrder([board("quiet", { relevant: false }), board("fresh"), board("old", { lastOk: iso(DAY - 5) })], DAY);
    expect(order.map((b) => b.slug)).toEqual(["old", "fresh", "quiet"]);
  });
  it("changes daily, so the same boards aren't refused each time", () => {
    const top = (d: number) => new Set(inOrder(many(200, { relevant: false }), d).slice(0, 50).map((b) => b.slug));
    expect(top(DAY)).toEqual(top(DAY));
    expect([...top(DAY)].filter((s) => top(DAY + 1).has(s)).length).toBeLessThan(30);
  });
});
