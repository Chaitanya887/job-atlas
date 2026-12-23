import { clsx, type ClassValue } from "clsx";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { twMerge } from "tailwind-merge";
import { countryName, regionOf } from "../../shared/countries.ts";
import { NO_PREFS, type Prefs } from "./score.ts";
import type { Company, Job as FullJob, Meta, Region, Role, Seniority, VisaStatus } from "../../shared/types.ts";

export const cn = (...x: ClassValue[]) => twMerge(clsx(x));
export type Job = Omit<FullJob, "board" | "lastSeen" | "ad" | "v"> & { src: string; cid: string };
export type SiteMeta = Meta & { files: Record<string, string> };

export const ROLE: Record<Role, string> = { software: "Software engineer", fullstack: "Full stack", frontend: "Frontend", backend: "Backend", mobile: "Mobile", devops: "DevOps & cloud", systems: "Systems", embedded: "Embedded", "data-eng": "Data engineering", "data-science": "Data science", ml: "ML & AI", security: "Security", qa: "QA & test", management: "Engineering management" };
export const LEVEL: Record<Seniority, string> = { intern: "Intern", junior: "Junior", mid: "Mid / not stated", senior: "Senior", lead: "Lead & above" };
export const VISA: Record<VisaStatus, { label: string; help: string; tone: string }> = {
  stated: { label: "Visa in ad", help: "The ad itself offers visa support.", tone: "bg-yes-soft text-yes" },
  sponsor: { label: "Known sponsor", help: "The company is a confirmed sponsor in this job's country. That does not promise this job is sponsored.", tone: "bg-accent-soft text-accent" },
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
export const VISA_ORDER = Object.keys(VISA) as VisaStatus[];
export const REGIONS: Region[] = ["Western Europe", "Nordics", "Southern Europe", "Central Europe & Baltics", "Rest of Europe", "East Asia", "Southeast Asia", "Middle East", "Remote"];
export { countryName, regionOf };

const DAY = 864e5;
export const dateOf = (j: Job) => j.posted ?? j.firstSeen;
export const daysAgo = (d: string) => Math.max(0, Math.floor((Date.now() - +new Date(d)) / DAY));
export const ago = (d: string) => { const n = daysAgo(d); return n === 0 ? "Today" : n === 1 ? "Yesterday" : n < 30 ? `${n} days ago` : n < 365 ? `${Math.floor(n / 30)} mo ago` : `${Math.floor(n / 365)} yr ago`; };
export const place = (j: Job) => j.places.map((p) => (p.cc === "RM" ? p.name || "Remote" : p.name && p.name !== countryName(p.cc) ? `${p.name}, ${countryName(p.cc)}` : countryName(p.cc)));
export const fmt = (n: number) => n.toLocaleString("en");

/* ---------- data ---------- */
export interface Data { meta?: SiteMeta; jobs: Job[]; companies: Company[]; loading: boolean; error?: string }
const get = async <T,>(p: string): Promise<T> => { const r = await fetch(`./data/${p}`); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json() as Promise<T>; };
export function useData(): Data {
  const [d, set] = useState<Data>({ jobs: [], companies: [], loading: true });
  useEffect(() => {
    let live = true;
    (async () => {
      const meta = await get<SiteMeta>(`meta.json?t=${Math.floor(Date.now() / 6e5)}`);
      const v = `?v=${encodeURIComponent(meta.updatedAt)}`;
      const [companies, ...parts] = await Promise.all([get<Company[]>("companies.json" + v), ...Object.keys(meta.files).map((f) => get<Job[]>(`jobs/${f}.json${v}`))]);
      if (live) set({ meta, companies, jobs: parts.flat(), loading: false });
    })().catch((e) => live && set((x) => ({ ...x, loading: false, error: String(e) })));
    return () => { live = false; };
  }, []);
  return d;
}

/* ---------- address bar holds the page and every filter, so any view can be shared ---------- */
const subscribe = (f: () => void) => { addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); };
export function useRoute() {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  return useMemo(() => { const [path = "", q = ""] = hash.replace(/^#\/?/, "").split("?"); return { path: decodeURIComponent(path) || "jobs", params: new URLSearchParams(q) }; }, [hash]);
}
export function setParams(path: string, params: URLSearchParams, push = false) {
  const q = params.toString();
  const url = `#/${path}${q ? "?" + q : ""}`;
  if (push) location.hash = url;
  else { history.replaceState(null, "", url); dispatchEvent(new HashChangeEvent("hashchange")); }
}
export const list = (p: URLSearchParams, k: string) => (p.get(k) ?? "").split(",").filter(Boolean);

/* ---------- saved / hidden / applied, on this device only ---------- */
export type Mark = "saved" | "hidden" | "applied";
type Marks = Record<Mark, string[]>;
const KEY = "ja.marks";
const readMarks = (): Marks => { try { return { saved: [], hidden: [], applied: [], ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return { saved: [], hidden: [], applied: [] }; } };
export function useMarks() {
  const [m, set] = useState(readMarks);
  const sets = useMemo(() => ({ saved: new Set(m.saved), hidden: new Set(m.hidden), applied: new Set(m.applied) }), [m]);
  const toggle = useCallback((k: Mark, id: string) => set((old) => {
    const next = { ...old, [k]: old[k].includes(id) ? old[k].filter((x) => x !== id) : [...old[k], id] };
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked: marks last for this visit */ }
    return next;
  }), []);
  return useMemo(() => ({ ...sets, toggle }), [sets, toggle]);
}
export type MarkApi = ReturnType<typeof useMarks>;

/* ---------- what suits you, on this device only ---------- */
const PREFS = "ja.prefs";
export function usePrefs() {
  const [p, set] = useState<Prefs>(() => { try { return { ...NO_PREFS, ...JSON.parse(localStorage.getItem(PREFS) ?? "{}") }; } catch { return NO_PREFS; } });
  const save = useCallback((next: Prefs) => { set(next); try { localStorage.setItem(PREFS, JSON.stringify(next)); } catch { /* storage blocked: lasts for this visit */ } }, []);
  return [p, save] as const;
}

/** The day of the previous visit. Jobs first seen after it are "new since last visit". */
export const lastVisit = (() => {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const v = JSON.parse(localStorage.getItem("ja.visit") ?? "{}") as { now?: string; prev?: string };
    const next = v.now === today ? v : { now: today, prev: v.now };
    localStorage.setItem("ja.visit", JSON.stringify(next));
    return next.prev;
  } catch { return undefined; }
})();
export function useMedia(q: string) {
  return useSyncExternalStore((f) => { const m = matchMedia(q); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, () => matchMedia(q).matches);
}
