/** Which boards to read today, and in which order. */
import type { Board } from "../shared/types.ts";
import { boardKey } from "../shared/types.ts";
import { FEEDS } from "./adapters/index.ts";

export const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** Workable blocks us after a few hundred requests. Reading its boards with jobs every third day leaves room for the ones we have never read. */
const DAYS_BETWEEN: Record<string, number> = { workable: 3 };

/** Boards with matching jobs daily, never-checked ones now, quiet ones weekly, dead ones monthly. `day` counts days since 1970. */
export function due(b: Board, day: number): boolean {
  if (FEEDS.has(b.ats)) return true;
  const turn = (days: number) => hash(boardKey(b)) % days === day % days;
  // A board that had jobs gets longer to recover from an outage.
  if ((b.fails ?? 0) >= (b.relevant ? 10 : 3)) return turn(28);
  if (!b.lastOk) return true;
  if (!b.relevant) return turn(7);
  const days = DAYS_BETWEEN[b.ats] ?? 1;
  // One that missed its turn is due every day until it loads, because its jobs are only kept for a week.
  return turn(days) || day - Math.floor(Date.parse(b.lastOk) / 864e5) >= days;
}

/** Boards with jobs first, the longest unread of them at the front. The rest changes daily, so a site that starts refusing us never hits the same boards each time. */
export function inOrder(boards: Board[], day: number): Board[] {
  const mix = new Map(boards.map((b) => [b, hash(`${day}:${boardKey(b)}`)]));
  return [...boards].sort((x, y) => Number(!!y.relevant) - Number(!!x.relevant) || (x.relevant ? (x.lastOk ?? "").localeCompare(y.lastOk ?? "") : 0) || mix.get(x)! - mix.get(y)!);
}
