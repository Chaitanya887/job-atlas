/** Some feeds only list their newest ads. This asks the pages of older ones whether the ad is still up. */
import type { Job } from "../shared/types.ts";
import { hash } from "./due.ts";
import { getText, HttpError, pool } from "./http.ts";

const DAY = 864e5, EVERY = 3, GAP = 1000, GIVE_UP = 5;

/** Jobs that are no longer in the feed but not too old to show. A third of them each day, so the site gets few requests. */
export function dueForCheck(known: Job[], inFeed: Job[], days: number, today: string): Job[] {
  const listed = new Set(inFeed.map((j) => j.id)), day = Math.floor(+new Date(today) / DAY);
  return known.filter((j) => !listed.has(j.id) && +new Date(today) - +new Date(j.posted ?? j.firstSeen) <= days * DAY && (hash(j.id) + day) % EVERY === 0);
}

/** Ids of the ads that were removed. Only a clear "gone" counts: on any other problem the job stays, and after five it stops asking. */
export async function findGone(jobs: Job[], deadline: number, gap = GAP): Promise<string[]> {
  const gone: string[] = [];
  let problems = 0;
  await pool(jobs, 1, async (j) => {
    if (Date.now() > deadline || problems >= GIVE_UP) return;
    try { await getText(j.url, { method: "HEAD" }, 1); } catch (e) {
      if (e instanceof HttpError && (e.status === 404 || e.status === 410)) gone.push(j.id); else problems++;
    }
    await new Promise((r) => setTimeout(r, gap));
  });
  return gone;
}
