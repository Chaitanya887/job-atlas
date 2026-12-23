/**
 * Last step of a daily run that failed: writes why into the day's log. Runs without npm ci.
 * node --experimental-strip-types scraper/log-failure.ts <logs folder> <folder with files saved by the failed job>
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { clean, history, recordFailure, runInfo, type PrepareReport } from "./log.ts";

const [dir = "logs", saved = "failed"] = process.argv.slice(2);
const info = runInfo();
const stored = history(dir).some((r) => r.id === info.id); // already on the data branch: only the website part failed
mkdirSync(dir, { recursive: true });
// merge.ts may have written a full log before the run stopped.
if (existsSync(saved) && !stored) for (const f of readdirSync(saved)) if (/^\d{4}-\d{2}-\d{2}\.(json|md)$/.test(f)) copyFileSync(join(saved, f), join(dir, f));
let report: PrepareReport | undefined;
try { report = JSON.parse(readFileSync(join(saved, "prepare-report.json"), "utf8")); } catch { /* the first step worked, or stopped before writing it */ }
const steps = (process.env.FAILED_STEPS ?? "").split("\n").filter(Boolean).slice(0, 5).map((s) => clean(s, 120));
recordFailure(dir, info, report?.fatal ? `the first step stopped: ${report.fatal}` : steps.length ? `this step failed: ${steps.join("; ")}` : "the run was cancelled or ran out of time", stored, report);
