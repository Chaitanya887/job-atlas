/** What is kept about every scan, and how to add it up for any choice of countries. Used by the scraper and by the dashboard. */

import type { Job, VisaStatus } from "./types.ts";

export const SCAN_FORMAT = 1;

/** Total, added and removed. Zeros at the end are left out to keep files small. */
export type Count = [total?: number, added?: number, removed?: number];
export type Dim = "site" | "role" | "level" | "visa" | "lang" | "remote";
export const DIMS: Dim[] = ["site", "role", "level", "visa", "lang", "remote"];
/** Jobs counted for every combination of countries that occurs, like "DE" or "DE+US". That keeps any choice of countries exact, because a job in two of them is one entry. */
export type Places = Record<string, { all: Count } & Partial<Record<Dim, Record<string, Count>>>>;

/** A new job worth opening from the daily report. */
export interface NewJob { title: string; company: string; places: Job["places"]; visa: VisaStatus; posted: string; url: string; /** the ad's own words about the visa, or the list the sponsor is on */ proof?: string }

/** How long before the scan the added jobs were posted. A page read for the first time also brings old ads, so "added" isn't "newly posted". */
export type Ages = Record<"week" | "month" | "quarter" | "older" | "undated", number>;

export interface ScanCounts {
  v: number;
  /** false when only totals are known, not what was added and removed */
  changes: boolean;
  places: Places;
  /** For every combination of countries that companies hire in: how many companies. */
  companies: Record<string, number>;
  /** Companies with new jobs: id -> name, and new jobs per combination of countries. */
  hiring: Record<string, { name: string; jobs: Record<string, number> }>;
  /** Pages known per hiring system: with jobs, quiet, not loading, never read. */
  pages?: Record<string, [jobs: number, quiet: number, failing: number, unread: number]>;
  /** The day's best new jobs, best first. Missing on scans from before they were recorded. */
  picks?: NewJob[];
  /** Missing on scans from before it was recorded. Adds up to the jobs added. */
  ages?: Ages;
  /** What didn't add up, in words. Normally empty. */
  checks: string[];
}

export interface ScanSource { source: string; due: number; read: number; failed: number; missed: number; found: number; siteBefore: number; siteAfter: number; added?: number; removed?: number; minutes: number; finished: boolean; crash?: string; texts?: number; textsFailed?: number; errors: { error: string; count: number; examples: string[] }[] }
/** The facts of one scan without its job counts. */
export interface ScanFacts {
  id: string; at: string; /** missing when the first step didn't report */ start?: string; url?: string; full: boolean; published: boolean; saved?: boolean; stopped?: string;
  jobsBefore: number; jobsAfter: number; added?: number; removed?: number; companies: number;
  sources: ScanSource[]; missing: string[]; reasons: { key: string; text: string; since?: string }[]; notes: string[];
  prepare?: { name: string; ok: boolean; seconds: number; result?: string; error?: string }[];
}
/** One file per scan, kept for good. */
export interface ScanFile { v: number; facts: ScanFacts; counts?: ScanCounts }

/** One scan in the list the dashboard loads first. */
export interface ScanEntry extends Partial<ScanFacts> {
  id: string; at: string; published: boolean; jobsAfter: number;
  /** its own file, when there is one with job counts */ file?: string;
  /** false when added and removed are unknown */ changes?: boolean;
  places?: Record<string, Count>; pages?: ScanCounts["pages"]; checks?: string[];
  /** parts that earlier scans have and this one should have too, but couldn't be made or saved */ lost?: ("counts" | "picks")[];
}
export interface ScanIndex { v: number; scans: ScanEntry[] }

/** The site shows new numbers only when the scan was published or at least stored. */
export const live = (s: { published: boolean; saved?: boolean }) => s.published || !!s.saved;

const has = (combo: string, picked: Set<string>) => !picked.size || combo.split("+").some((c) => picked.has(c));
export const plus = (a: Count, b: Count): [number, number, number] => [(a[0] ?? 0) + (b[0] ?? 0), (a[1] ?? 0) + (b[1] ?? 0), (a[2] ?? 0) + (b[2] ?? 0)];
/** Adds up the combinations that touch a chosen country. Nothing chosen means everything. */
export function total(places: Record<string, Count>, picked: Set<string>): [number, number, number] {
  let sum: [number, number, number] = [0, 0, 0];
  for (const k in places) if (has(k, picked)) sum = plus(sum, places[k]!);
  return sum;
}
export function split(places: Places, dim: Dim, picked: Set<string>): Record<string, [number, number, number]> {
  const out: Record<string, [number, number, number]> = {};
  for (const k in places) if (has(k, picked)) for (const [v, c] of Object.entries(places[k]![dim] ?? {})) out[v] = plus(out[v] ?? [0, 0, 0], c);
  return out;
}
export const companiesIn = (c: ScanCounts, picked: Set<string>) => Object.entries(c.companies).reduce((n, [k, x]) => (has(k, picked) ? n + x : n), 0);
export function hiringIn(c: ScanCounts, picked: Set<string>, top = 10) {
  return Object.entries(c.hiring).map(([id, h]) => ({ id, name: h.name, jobs: Object.entries(h.jobs).reduce((n, [k, x]) => (has(k, picked) ? n + x : n), 0) }))
    .filter((x) => x.jobs).sort((a, b) => b.jobs - a.jobs || a.name.localeCompare(b.name)).slice(0, top);
}
