import type { Role } from "../../shared/types.ts";
import { countryName, dateOf, daysAgo, LEVEL, ROLE, type Job } from "./lib.ts";

export interface Prefs { roles: Role[]; years: number | null; countries: string[]; skills: string[] }
export const NO_PREFS: Prefs = { roles: [], years: null, countries: [], skills: [] };
export const hasPrefs = (p: Prefs) => p.roles.length + p.countries.length + p.skills.length > 0 || p.years !== null;

/** Used only when the ad gives no number of years: the range a title usually means. */
const USUAL: Record<Job["seniority"], [number, number] | undefined> = { intern: [0, 0], junior: [0, 2], mid: undefined, senior: [5, 12], lead: [8, 40] };

/** How well a job fits, and why. Reasons are in order of weight, and minus points are explained too. */
export function score(j: Job, p: Prefs): { points: number; why: string[] } {
  const parts: [number, string][] = [];
  if (p.roles.includes(j.role)) parts.push([30, ROLE[j.role]]);
  if (p.years !== null) {
    if (j.exp) {
      const gap = j.exp.min - p.years;
      const asks = `asks ${j.exp.min}+ years`;
      parts.push(gap > 0 ? [gap <= 1 ? -4 : -25, asks] : j.exp.max !== undefined && p.years > j.exp.max + 2 ? [-6, `asks ${j.exp.min}–${j.exp.max} years`] : [18, asks]);
    } else {
      const usual = USUAL[j.seniority];
      if (usual) parts.push(p.years < usual[0] ? [p.years + 1 >= usual[0] ? -4 : -18, `${LEVEL[j.seniority]} level`] : p.years > usual[1] ? [-12, `${LEVEL[j.seniority]} level`] : [12, `${LEVEL[j.seniority]} level`]);
    }
  }
  const skills = j.tech.filter((t) => p.skills.includes(t));
  if (skills.length) parts.push([Math.min(4, skills.length) * 6, skills.slice(0, 3).join(", ")]);
  const cc = j.places.find((x) => p.countries.includes(x.cc))?.cc;
  if (cc) parts.push([20, cc === "RM" ? "Remote" : countryName(cc)]);
  const visa = { stated: [20, "visa in ad"], sponsor: [12, "known sponsor"], past: [9, "sponsored before"], relocation: [8, "relocation help"], possible: [4, "possible sponsor"], none: [-25, "no sponsorship"], unknown: undefined }[j.visa.s] as [number, string] | undefined;
  if (visa) parts.push(visa);
  const age = daysAgo(dateOf(j));
  if (age <= 14) parts.push([age <= 3 ? 10 : 6, "recent"]);
  else if (age > 90) parts.push([-12, "old ad"]);
  parts.sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]));
  return { points: parts.reduce((n, [x]) => n + x, 0), why: parts.map(([, w]) => w) };
}
