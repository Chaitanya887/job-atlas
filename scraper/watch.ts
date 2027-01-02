/**
 * Decides what the checker does next, so that every day ends with a correct report. Plain Node, no packages.
 * node --experimental-strip-types scraper/watch.ts <logs folder>            after a scan, and a few times a day
 * node --experimental-strip-types scraper/watch.ts <logs folder> --repair   when the page turned out to be wrong
 */
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { live } from "../shared/scans.ts";
import { history, type RunLog } from "./log.ts";

/** One run on GitHub, as `gh run list` gives it. */
export interface Run { status: string; conclusion?: string; event: string; createdAt: string }
/** Scans a day, counting the timer's own, and rebuilds a day. More would only bother the job sites or go round in circles. */
export const SCANS = 2, REBUILDS = 3;
/** The timer starts the scan at 00:30 UTC. Before this, a missing scan isn't late yet. */
const LATE_AFTER = "01:30";

export type Next = "wait" | "scan" | "check";
export function decide(now: string, scans: Run[], rebuilds: Run[], logged: Pick<RunLog, "at" | "published" | "saved">[]): { next: Next; why: string } {
  const day = now.slice(0, 10), today = scans.filter((r) => r.createdAt.startsWith(day));
  if ([...scans, ...rebuilds].some((r) => r.status !== "completed")) return { next: "wait", why: "A scan or a rebuild is still going. This starts again when it ends." };
  if (logged.some((r) => live(r) && r.at.startsWith(day))) return { next: "check", why: "Today's scan is stored." };
  if (now.slice(11, 16) < LATE_AFTER) return { next: "check", why: "Today's scan isn't due yet." };
  if (today.length >= SCANS) return { next: "check", why: `Today's scan failed ${today.length} times. The report says so, and tomorrow's scan is a fresh try.` };
  return { next: "scan", why: today.length ? "Today's scan failed, so it is tried once more." : "The timer didn't start today's scan, so this does." };
}
/** Rebuilding again and again wouldn't help, so after a few it asks for a person. Those after a push don't count. */
export const mayRebuild = (now: string, rebuilds: Run[]) => rebuilds.filter((r) => r.event === "workflow_dispatch" && r.createdAt.startsWith(now.slice(0, 10))).length < REBUILDS;

const gh = (...args: string[]) => execFileSync("gh", args, { encoding: "utf8" });
const runs = (file: string): Run[] => JSON.parse(gh("run", "list", "--workflow", file, "--limit", "30", "--json", "status,conclusion,event,createdAt"));
const start = (file: string) => gh("workflow", "run", file, "--ref", "main");

async function main(logs: string, repair: boolean) {
  const look = () => decide(new Date().toISOString(), runs("daily.yml"), runs("site.yml"), history(logs));
  if (repair) {
    if (!mayRebuild(new Date().toISOString(), runs("site.yml"))) { console.log("::error::The report is still wrong after several rebuilds, so it needs a person. The step before this one says what is wrong."); process.exit(1); }
    start("site.yml"); console.log("::warning::The report page was wrong or out of date. It is being rebuilt, and checked again after that."); return;
  }
  let { next, why } = look();
  // The run that started this may need a moment to end.
  for (let i = 0; next === "wait" && i < 8; i++) { await new Promise((r) => setTimeout(r, 15_000)); ({ next, why } = look()); }
  // A site or GitHub itself may be down for a moment, so a second try waits a little. Someone may start one by hand meanwhile.
  if (next === "scan" && /failed/.test(why)) { await new Promise((r) => setTimeout(r, 10 * 6e4)); ({ next, why } = look()); }
  console.log(`${next}: ${why}`);
  if (next === "scan") { start("daily.yml"); console.log(`::warning::${why}`); }
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `next=${next}\n`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv[2] ?? "state/logs", process.argv.includes("--repair"));
