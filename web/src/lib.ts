import { clsx, type ClassValue } from "clsx";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { twMerge } from "tailwind-merge";
import { continentOf, CONTINENTS, countryName, type Continent } from "../../shared/countries.ts";
import type { Prefs } from "./score.ts";
import type { Company, Job as FullJob, Meta, RemoteScope, Role, Seniority, VisaStatus } from "../../shared/types.ts";

export const cn = (...x: ClassValue[]) => twMerge(clsx(x));
export type Job = Omit<FullJob, "board" | "lastSeen" | "ad" | "v"> & { src: string; cid: string };
export type SiteMeta = Meta & { files: Record<string, string> };

export const ROLE: Record<Role, string> = { software: "Software engineer", fullstack: "Full stack", frontend: "Frontend", backend: "Backend", mobile: "Mobile", devops: "DevOps & cloud", systems: "Systems", embedded: "Embedded", "data-eng": "Data engineering", "data-science": "Data science", ml: "ML & AI", security: "Security", qa: "QA & test", management: "Engineering management" };
export const LEVEL: Record<Seniority, string> = { intern: "Intern", junior: "Junior", mid: "Mid / not stated", senior: "Senior", lead: "Lead & above" };
export const VISA: Record<VisaStatus, { label: string; help: string; tone: string }> = {
  stated: { label: "Visa in ad", help: "The ad itself offers visa support.", tone: "bg-yes-soft text-yes" },
  sponsor: { label: "Known sponsor", help: "The company is a confirmed sponsor in this job's country. That does not promise this job is sponsored.", tone: "bg-accent-soft text-accent" },
  past: { label: "Sponsored before", help: "Government records show this company got work visas or permits approved in an earlier year. It may not sponsor now.", tone: "bg-accent-soft text-accent" },
  relocation: { label: "Relocation help", help: "The ad offers relocation help but does not mention a visa.", tone: "bg-info-soft text-info" },
  possible: { label: "Possible sponsor", help: "A similar name is on a sponsor register, or the company is on a less certain list. Check before relying on it.", tone: "bg-maybe-soft text-maybe" },
  unknown: { label: "Unknown", help: "No evidence either way. Ask the company.", tone: "bg-soft text-muted" },
  none: { label: "No sponsorship", help: "The ad says the company will not sponsor.", tone: "bg-no-soft text-no" },
};
/** An ad older than this may be left up permanently rather than be a live opening. */
export const OLD_DAYS = 90;
export const isOld = (j: Job) => daysAgo(dateOf(j)) > OLD_DAYS;
export const needsLanguage = (j: Job) => j.lang?.s === "needed";
export const languageNote = (j: Job) => (j.lang?.s === "needed" ? `${j.lang.l?.join(" and ")} needed` : j.lang?.s === "plus" ? `${j.lang.l?.join(" or ")} a plus` : "");
/** Remote jobs that someone living in India may take, as far as the ad says. */
export const REMOTE: Record<RemoteScope, { label: string; help: string }> = {
  worldwide: { label: "Open worldwide", help: "The ad says it takes people from anywhere." },
  asia: { label: "Open to Asia", help: "The ad says it takes people from Asia or Asia-Pacific. Check that India is included." },
  india: { label: "Open to India", help: "The ad names India." },
  limited: { label: "Limited", help: "Only for people living in the places named." },
  unstated: { label: "Not stated", help: "The ad doesn't say who may apply. Ask before spending time on it." },
};
export const fromIndia = (j: Job) => j.rem?.s === "worldwide" || j.rem?.s === "asia" || j.rem?.s === "india";
export const years = (j: Job) => (j.exp ? `${j.exp.min}${j.exp.max ? `–${j.exp.max}` : "+"} ${j.exp.min === 1 && !j.exp.max ? "year" : "years"}` : "");
export const VISA_ORDER = Object.keys(VISA) as VisaStatus[];
export { continentOf, CONTINENTS, countryName };
/** The countries plus each of their continents once, so a job open in ten European countries counts once for Europe. */
export const withContinents = (codes: string[]) => [...new Set(codes.flatMap((c) => { const k = continentOf(c); return k ? [c, k] : [c]; }))];
/** Countries for a filter, busiest first, and the number beside each continent. */
export function countryOptions(codes: string[], counts: Record<string, number>) {
  const options = [...new Set(codes)].map((c) => ({ value: c, label: countryName(c), count: counts[c] ?? 0, group: continentOf(c) as string | undefined }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  return { options, groups: CONTINENTS.map((c): [Continent, number] => [c, counts[c] ?? 0]) };
}
/** Filters in use: a whole continent is one choice, not forty. */
export function countPicks(selected: string[], options: { value: string; group?: string }[]) {
  const left = new Set(selected);
  let n = 0;
  for (const all of Map.groupBy(options.filter((o) => o.group), (o) => o.group).values()) if (all.every((o) => left.has(o.value))) { n++; all.forEach((o) => left.delete(o.value)); }
  return n + left.size;
}

export const MAX_YEARS = 15;
/** Whole years from 0 to 15, or null for "not set" and for anything else found in an address or in storage. */
export const yearsIn = (v: unknown) => { const n = typeof v === "string" && v.trim() ? Number(v) : v; return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= MAX_YEARS ? n : null; };
const DAY = 864e5;
export const dateOf = (j: Job) => j.posted ?? j.firstSeen;
export const daysAgo = (d: string) => Math.max(0, Math.floor((Date.now() - +new Date(d)) / DAY));
export const ago = (d: string) => { const n = daysAgo(d); return n === 0 ? "Today" : n === 1 ? "Yesterday" : n < 30 ? `${n} days ago` : n < 365 ? `${Math.floor(n / 30)} mo ago` : `${Math.floor(n / 365)} yr ago`; };
/** Date and time where the reader is, like "24 Dec 2026, 5:57 am" */
export const when = (d: string) => new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
/** Scans start at the same time every day and take about an hour, so a normal day never gets this old. */
export const overdue = (d: string) => Date.now() - +new Date(d) > 32 * 36e5;
export const place = (j: Job) => j.places.map((p) => (p.cc === "RM" ? p.name || "Remote" : p.name && p.name !== countryName(p.cc) ? `${p.name}, ${countryName(p.cc)}` : countryName(p.cc)));
export const fmt = (n: number) => n.toLocaleString("en");

/* ---------- data ---------- */
const US_FILE = "united-states";
export interface Data { meta?: SiteMeta; jobs: Job[]; companies: Company[]; loading: boolean; error?: string; /** parts that didn't load, in words */ missing: string[]; retrying: boolean; retry: () => void; /** off, or how far the US download is */ us: "off" | "loading" | "on" | "failed"; /** companies hiring only in the US, and those with no matching job now */ rest: "off" | "loading" | "on" | "failed" }
/** Tries twice, because most failures on a phone are a short loss of signal. */
const get = <T,>(p: string) => fetchJson<T>(`./data/${p}`);
export async function fetchJson<T>(url: string, again = true): Promise<T> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(90_000) });
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return await r.json() as T;
  } catch (e) {
    if (!again) throw e;
    await new Promise((f) => setTimeout(f, 800));
    return fetchJson<T>(url, false);
  }
}
const arrays = (o: any, ...keys: string[]) => keys.every((k) => Array.isArray(o?.[k]));
/** Leaves out entries the pages can't show, and a job that is in two files during an update. */
export function usableJobs(xs: unknown): Job[] {
  if (!Array.isArray(xs)) throw new Error("job file is not a list");
  const seen = new Set<string>();
  return (xs as Job[]).filter((j) => { const ok = !!j?.id && !!j.title && !!j.company && arrays(j, "places", "tech") && !!j.places[0]?.cc && !!VISA[j.visa?.s] && !seen.has(j.id); if (ok) seen.add(j.id); return ok; });
}
export function usableCompanies(xs: unknown): Company[] {
  if (!Array.isArray(xs)) throw new Error("company file is not a list");
  return (xs as Company[]).filter((c) => !!c?.id && !!c.name && arrays(c, "countries", "roles", "tech", "evidence"));
}
type Loaded = Pick<Data, "meta" | "jobs" | "companies" | "loading" | "error" | "missing">;
/** One part failing leaves the others usable. Nothing at all is an error. */
async function load(attempt: number): Promise<Loaded> {
  const meta = await get<SiteMeta>(`meta.json?t=${Math.floor(Date.now() / 6e5)}-${attempt}`);
  if (!meta?.updatedAt || !meta.files || !meta.byCountry) throw new Error("meta.json is incomplete");
  const v = `?v=${encodeURIComponent(meta.updatedAt)}`, regions = Object.keys(meta.files).filter((f) => f !== US_FILE), missing: string[] = [];
  const part = <T,>(name: string, p: Promise<T[]>) => p.catch((e) => { console.error(`Didn't load: ${name}`, e); missing.push(name); return [] as T[]; });
  const [companies, ...parts] = await Promise.all([
    part("company details", get("companies.json" + v).then(usableCompanies)),
    ...regions.map((f) => part(f === "remote" ? "remote jobs" : `jobs in ${meta.files[f]}`, get(`jobs/${f}.json${v}`).then(usableJobs))),
  ]);
  if (regions.length && missing.filter((m) => m !== "company details").length === regions.length) throw new Error("no job file loaded");
  return { meta, companies, jobs: usableJobs(parts.flat()), loading: false, missing };
}
/** US jobs are a large separate download, fetched the first time they are asked for. */
export function useData(wantUS: boolean, wantRest: boolean): Data {
  const [d, set] = useState<Loaded>({ jobs: [], companies: [], loading: true, missing: [] });
  const [usa, setUsa] = useState<{ jobs: Job[]; companies: Company[] } | "failed">();
  const [rest, setRest] = useState<{ us: Company[]; quiet: Company[] } | "failed">();
  const [attempt, setAttempt] = useState(0), [retrying, setRetrying] = useState(false);
  const v = d.meta && `?v=${encodeURIComponent(d.meta.updatedAt)}`;
  const retry = useCallback(() => { setUsa((u) => (u === "failed" ? undefined : u)); setRest((x) => (x === "failed" ? undefined : x)); setRetrying(true); setAttempt((n) => n + 1); }, []);
  useEffect(() => {
    let live = true;
    // What already loaded stays on screen while trying again.
    load(attempt).then((x) => live && set(x)).catch((e) => { console.error(e); if (live) set((x) => ({ ...x, loading: false, ...(!x.meta && { error: String(e) }) })); }).finally(() => live && setRetrying(false));
    return () => { live = false; };
  }, [attempt]);
  useEffect(() => {
    if (!wantUS || !v || usa) return;
    let live = true;
    (d.meta!.files[US_FILE] ? Promise.all([get(`jobs/${US_FILE}.json${v}`).then(usableJobs), get(`companies-us.json${v}`).then(usableCompanies)]) : Promise.resolve([[], []] as [Job[], Company[]]))
      .then(([jobs, companies]) => live && setUsa({ jobs, companies })).catch((e) => { console.error("Didn't load: US jobs", e); if (live) setUsa("failed"); });
    return () => { live = false; };
  }, [wantUS, v, usa]);
  useEffect(() => {
    if (!wantRest || !v || rest) return;
    let live = true;
    Promise.all([get(`companies-us.json${v}`).then(usableCompanies), get<Partial<Company>[]>(`companies-quiet.json${v}`).then((xs) => usableCompanies(xs.map((c) => ({ countries: [], roles: [], tech: [], open: 0, newWeek: 0, statedJobs: 0, gem: 0, ...c }))))])
      .then(([us, quiet]) => live && setRest({ us, quiet })).catch((e) => { console.error("Didn't load: companies without jobs", e); if (live) setRest("failed"); });
    return () => { live = false; };
  }, [wantRest, v, rest]);
  const broken = !!d.error || d.missing.length > 0 || (wantUS && usa === "failed") || (wantRest && rest === "failed");
  useEffect(() => { if (broken) { addEventListener("online", retry); return () => removeEventListener("online", retry); } }, [broken, retry]);
  const all = useMemo(() => {
    const us = !wantUS ? "off" as const : !usa ? "loading" as const : usa === "failed" ? "failed" as const : "on" as const;
    const more = !wantRest ? "off" as const : !rest ? "loading" as const : rest === "failed" ? "failed" as const : "on" as const;
    const usOnly = more === "on" ? (rest as { us: Company[] }).us : us === "on" ? (usa as { companies: Company[] }).companies : undefined;
    // Company figures include the US whenever its companies are listed.
    const companies = usOnly ? [...d.companies.map((c) => (c.us ? { ...c, open: c.open + c.us, countries: [...c.countries, "US"] } : c)), ...usOnly.map((c) => ({ ...c, open: c.us ?? 0 }))].sort((a, b) => b.open - a.open) : d.companies;
    return { ...d, us, rest: more, jobs: us === "on" ? usableJobs([...d.jobs, ...(usa as { jobs: Job[] }).jobs]) : d.jobs, companies: more === "on" ? [...companies, ...(rest as { quiet: Company[] }).quiet] : companies };
  }, [d, usa, wantUS, rest, wantRest]);
  return useMemo(() => ({ ...all, retrying, retry }), [all, retrying, retry]);
}

/* ---------- kept in this browser ---------- */
export const NOT_SAVED = "ja:not-saved";
/** What was stored, or nothing when storage is blocked or the value is damaged. */
function stored(key: string): Record<string, unknown> {
  try { const v = JSON.parse(localStorage.getItem(key) ?? "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; }
}
/** Storage can be blocked or full. The page then says so instead of quietly losing what you save. */
export function keep(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { dispatchEvent(new Event(NOT_SAVED)); }
}
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
/** Lists you made yourself. They show everything in them, whatever the filters say. */
export const OWN_LISTS = ["saved", "applied", "hidden"] as const;
/** The US is in once it is chosen as a country. Your own lists need it too, because a saved job can be there. */
export const needsUS = (path: string, params: URLSearchParams, marks: Record<Mark, Set<string>>) => {
  const own = OWN_LISTS.find((v) => path === "jobs" && v === params.get("view"));
  return list(params, "country").includes("US") || (!!own && marks[own].size > 0);
};

/* ---------- address bar holds the page and every filter, so any view can be shared ---------- */
const subscribe = (f: () => void) => { addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); };
/** A mistyped "%" in the address must not break the page. */
const decoded = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
export function useRoute() {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  return useMemo(() => { const [path = "", q = ""] = hash.replace(/^#\/?/, "").split("?"); return { path: decoded(path) || "jobs", params: new URLSearchParams(q) }; }, [hash]);
}
export function setParams(path: string, params: URLSearchParams, push = false) {
  const q = params.toString();
  const url = `#/${path}${q ? "?" + q : ""}`;
  if (push) location.hash = url;
  else { history.replaceState(null, "", url); dispatchEvent(new HashChangeEvent("hashchange")); }
}
/** The search box and the address follow each other: typing updates the address, and a menu link or the Back button updates the box. */
export function useSearchText(params: URLSearchParams, put: (k: string, v: string) => void) {
  const inAddress = params.get("q") ?? "", [q, show] = useState(inAddress), query = useDeferredValue(q.trim());
  const known = useRef(inAddress), typed = useRef(false), save = useRef(put); save.current = put;
  const setQ = useCallback((v: string) => { typed.current = true; show(v); }, []);
  useEffect(() => { if (inAddress !== known.current) { known.current = inAddress; typed.current = false; show(inAddress); } }, [inAddress]);
  useEffect(() => { const t = setTimeout(() => { if (typed.current && known.current !== query) /* never write back what the address itself just changed */ { known.current = query; save.current("q", query); } }, 250); return () => clearTimeout(t); }, [query]);
  return [q, setQ, query] as const;
}
export const list = (p: URLSearchParams, k: string) => (p.get(k) ?? "").split(",").filter(Boolean);

/* ---------- saved / hidden / applied, on this device only ---------- */
export type Mark = "saved" | "hidden" | "applied";
type Marks = Record<Mark, string[]>;
const KEY = "ja.marks";
const readMarks = (): Marks => { const m = stored(KEY); return { saved: strings(m.saved), hidden: strings(m.hidden), applied: strings(m.applied) }; };
export function useMarks() {
  const [m, set] = useState(readMarks);
  const sets = useMemo(() => ({ saved: new Set(m.saved), hidden: new Set(m.hidden), applied: new Set(m.applied) }), [m]);
  const toggle = useCallback((k: Mark, id: string) => set((old) => {
    const next = { ...old, [k]: old[k].includes(id) ? old[k].filter((x) => x !== id) : [...old[k], id] };
    keep(KEY, JSON.stringify(next));
    return next;
  }), []);
  return useMemo(() => ({ ...sets, toggle }), [sets, toggle]);
}
export type MarkApi = ReturnType<typeof useMarks>;

/* ---------- what suits you, on this device only ---------- */
const PREFS = "ja.prefs";
export function usePrefs() {
  const [p, set] = useState<Prefs>(() => { const v = stored(PREFS); return { roles: strings(v.roles).filter((r): r is Role => r in ROLE), years: yearsIn(v.years), countries: strings(v.countries), skills: strings(v.skills) }; });
  const save = useCallback((next: Prefs) => { set(next); keep(PREFS, JSON.stringify(next)); }, []);
  return [p, save] as const;
}

/** The day of the previous visit. Jobs first seen after it are "new since last visit". */
export const lastVisit = (() => {
  const today = new Date().toISOString().slice(0, 10), v = stored("ja.visit") as { now?: string; prev?: string };
  const next = v.now === today ? v : { now: today, prev: v.now };
  try { localStorage.setItem("ja.visit", JSON.stringify(next)); } catch { return undefined; }
  return next.prev;
})();
export function useMedia(q: string) {
  return useSyncExternalStore((f) => { const m = matchMedia(q); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, () => matchMedia(q).matches);
}
