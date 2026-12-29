import { ArrowLeft, ChevronLeft, ChevronRight, MapPin, Moon, Sun } from "lucide-react";
import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { sourceName } from "../../../shared/sources.ts";
import { live, SCAN_FORMAT, total, type ScanCounts, type ScanEntry, type ScanIndex } from "../../../shared/scans.ts";
import "../index.css";
import { cn, continentOf, CONTINENTS, countPicks, countryName, countryOptions, fetchJson, fmt, keep, list, overdue, setParams, useRoute, when } from "../lib.ts";
import { Button, Empty, Facet, Sheet } from "../ui.tsx";
import { shortDay } from "./charts.tsx";
import { HealthTab, Outcome } from "./health-tab.tsx";
import { JobsTab, type Details } from "./jobs-tab.tsx";
import { byCountry, dayOf, duration, inRange, minutesOf, nextScan, problems, usable } from "./model.ts";
import { link, Safe, Section } from "./parts.tsx";

const REPO = "https://github.com/Chaitanya887/job-atlas", RANGES = [7, 30, 90];
const clock = (d: Date | string) => new Date(d).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true });

function useIndex() {
  const [s, set] = useState<{ scans?: ScanEntry[]; failed?: boolean }>({}), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let on = true;
    fetchJson<ScanIndex>(`../data/scans/index.json?t=${Math.floor(Date.now() / 6e5)}-${attempt}`)
      .then((x) => { if (!Array.isArray(x?.scans)) throw new Error("not a list of scans"); if (on) set({ scans: usable(x.scans) }); })
      .catch((e) => { console.error(e); if (on) set((o) => ({ ...o, failed: true })); });
    return () => { on = false; };
  }, [attempt]);
  return { ...s, retry: useCallback(() => { set({}); setAttempt((n) => n + 1); }, []) };
}
/** The full counts of the scans in view. The page keeps showing the old ones until the new ones are here. */
function useCounts(files: string[]) {
  const known = useRef(new Map<string, ScanCounts | null>()), [, redraw] = useState(0), want = files.join();
  const load = useCallback((again = false) => { for (const f of want.split(",").filter(Boolean)) if (again ? known.current.get(f) === null : !known.current.has(f)) {
    known.current.set(f, undefined as never);
    fetchJson<ScanCounts>(`../data/scans/${f}`).then((x) => { if (!(x?.v <= SCAN_FORMAT) || !x.places) throw new Error("unknown format"); known.current.set(f, x); }).catch((e) => { console.error(e); known.current.set(f, null); }).finally(() => redraw((n) => n + 1));
  } }, [want]);
  useEffect(() => load(), [load]);
  const get = (f?: string) => (f ? known.current.get(f) ?? undefined : undefined);
  return { get, loading: files.some((f) => known.current.get(f) === undefined), failed: files.some((f) => known.current.get(f) === null), retry: () => { load(true); redraw((n) => n + 1); } };
}

function Header() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const flip = () => { const d = !dark; setDark(d); document.documentElement.classList.toggle("dark", d); keep("ja.theme", d ? "dark" : "light"); };
  return (
    <header className="flex shrink-0 items-center gap-3 border-b bg-card px-4">
      <h1 className="py-3 text-base font-bold tracking-tight whitespace-nowrap"><span className="hidden sm:inline">Job Atlas </span>Dashboard</h1>
      <a href="../" className="ml-auto inline-flex items-center gap-1.5 font-medium text-muted hover:text-ink"><ArrowLeft className="size-4" />Back to jobs</a>
      <Button variant="ghost" size="icon" onClick={flip} aria-label={dark ? "Use light theme" : "Use dark theme"}>{dark ? <Sun /> : <Moon />}</Button>
    </header>
  );
}

function Status({ scan, newest }: { scan: ScanEntry; newest: boolean }) {
  const late = newest && overdue(scan.at), next = nextScan(), logged = Date.now() - +new Date(scan.at) < 13 * 864e5, day = dayOf(scan);
  return (
    <Section at={scan.id} title={late ? "The daily scan is overdue" : newest ? "Latest scan" : `Scan of ${shortDay(day)}`} className={late ? "border-maybe" : undefined}>
      {late && <p className="mb-2 font-medium text-maybe">The last scan finished {when(scan.at)}, and none has reported since. The jobs on the site are from then. You can <a className={link} href={`${REPO}/actions/workflows/daily.yml`}>start one on GitHub</a>.</p>}
      <p className="text-lg font-semibold"><Outcome scan={scan} /></p>
      <p className="mt-1">{scan.start ? <>Started {when(scan.start)}, finished {dayOf({ at: scan.start }) === day ? clock(scan.at) : when(scan.at)}, took {duration(minutesOf(scan))}.</> : <>Finished {when(scan.at)}.</>}{scan.full && " This was a full scan of every page."}{newest && !late && <> The next one starts at about {clock(next)}.</>}</p>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
        {logged && <a className={link} href={`${REPO}/blob/data/logs/${day}.md`}>Day's log</a>}
        {scan.url && <a className={link} href={scan.url}>Full log on GitHub</a>}
        <a className={link} href={`${REPO}/blob/main/history/README.md`}>History of all scans</a>
      </p>
    </Section>
  );
}
function Attention({ scans, scan }: { scans: ScanEntry[]; scan: ScanEntry }) {
  const list = problems(scans, scan, sourceName), sign = ["✕", "!", "i"], tone = ["bg-no-soft text-no", "bg-maybe-soft text-maybe", "bg-info-soft text-info"], word = ["Important", "Worth a look", "For information"];
  if (!list.length) return <p>{scan.sources ? "Nothing. Every site worked." : "Details weren't kept for this scan."}</p>;
  return <ul className="grid gap-2.5">{list.map((p) => <li key={p.text} className="flex gap-2.5"><span className={cn("mt-px grid size-[18px] shrink-0 place-items-center rounded text-xs font-bold", tone[p.level])}><span aria-hidden>{sign[p.level]}</span><span className="sr-only">{word[p.level]}: </span></span><div className="min-w-0"><p className={cn("break-words", p.level === 0 && "font-medium")}>{p.text}</p><p className="text-[13px] text-muted">{p.n > 1 ? `${p.n} scans in a row, since ${shortDay(p.since!)}. ` : "New in this scan. "}{p.help}</p></div></li>)}</ul>;
}

function Dashboard() {
  const { path, params } = useRoute(), index = useIndex(), [choosing, setChoosing] = useState(false);
  const tab = path === "health" ? "health" : "jobs", scans = index.scans;
  const at = scans ? scans.findIndex((s) => s.id === params.get("scan")) : -1, i = scans ? (at < 0 ? scans.length - 1 : at) : -1, scan = scans?.[i];
  const asked = Number(params.get("days")), range = RANGES.includes(asked) ? asked : 30, places = params.get("in") ?? "";
  const picked = useMemo(() => new Set(places.split(",").filter(Boolean)), [places]);
  const go = (to: string, change: Record<string, string | null>) => { const p = new URLSearchParams(params); for (const k in change) change[k] ? p.set(k, change[k]!) : p.delete(k); setParams(to, p); };
  const pick = (k: number) => go(tab, { scan: k === scans!.length - 1 ? null : scans![k]!.id });

  const withCounts = scans?.filter((s) => s.file && live(s)) ?? [], before = scan && withCounts.filter((s) => s.at < scan.at).at(-1), start = scan && inRange(withCounts, scan, range).find((s) => s.id !== scan.id);
  const counts = useCounts(tab === "jobs" ? [scan?.file, before?.file, start?.file].filter((f) => f !== undefined) : []);
  const pair = (s?: ScanEntry) => { const c = counts.get(s?.file); return s && c ? { day: dayOf(s), counts: c } : undefined; };
  const details: Details = { now: counts.get(scan?.file), before: pair(before), start: pair(start) };

  const options = useMemo(() => {
    const all = scan?.places ?? {}, codes = byCountry(all), n: Record<string, number> = {};
    for (const c of codes) n[c] = total(all, new Set([c]))[0];
    for (const k of CONTINENTS) n[k] = total(all, new Set([...codes.filter((c) => continentOf(c) === k), "?"]))[0];
    return countryOptions([...codes, ...picked], n);
  }, [scan, picked]);
  const chosen = [...picked], label = !chosen.length ? "All locations" : chosen.length === 1 ? countryName(chosen[0]!) : CONTINENTS.find((k) => { const g = options.options.filter((o) => o.group === k); return g.length === chosen.length && g.every((o) => picked.has(o.value)); }) ?? `${countPicks(chosen, options.options)} locations`;

  if (!scans || !scan) return <div className="h-full">{!scans && !index.failed ? <Empty title="Loading the dashboard…" /> : scans ? <Empty title="No scans yet"><p>The first one will show up here when it finishes.</p></Empty>
    : <Empty title="The dashboard's data is missing"><p>The jobs aren't affected. Check your connection and try again, or read the <a className={link} href={`${REPO}/blob/main/history/README.md`}>history of all scans</a>.</p><Button className="mt-3" onClick={index.retry}>Try again</Button></Empty>}</div>;
  const key = [scan.id, range, places, tab].join("|"), view = { scans, scan, range, picked };
  return (
    <main className="h-full overflow-y-auto"><div className="mx-auto grid max-w-7xl gap-4 px-4 py-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-1">
          <Button size="icon" className="size-8" aria-label="Previous scan" disabled={i === 0} onClick={() => pick(i - 1)}><ChevronLeft /></Button>
          <select aria-label="Scan" value={scan.id} onChange={(e) => pick(scans.findIndex((s) => s.id === e.target.value))} className="h-8 max-w-52 rounded-md border bg-card px-2 font-medium">{[...scans].reverse().map((s) => <option key={s.id} value={s.id}>{when(s.at)}</option>)}</select>
          <Button size="icon" className="size-8" aria-label="Next scan" disabled={i === scans.length - 1} onClick={() => pick(i + 1)}><ChevronRight /></Button>
          {i < scans.length - 1 && <Button size="sm" variant="ghost" onClick={() => pick(scans.length - 1)}>Latest</Button>}
        </div>
        <div role="group" aria-label="Time range" className="flex gap-1">{RANGES.map((r) => <Button key={r} size="sm" variant={r === range ? "on" : "outline"} aria-pressed={r === range} onClick={() => go(tab, { days: r === 30 ? null : String(r) })}>{r} days</Button>)}</div>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Status scan={scan} newest={i === scans.length - 1} />
        <Section at={scan.id} title="Needs attention"><Attention scans={scans} scan={scan} /></Section>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b">
        <nav aria-label="Dashboard" className="flex">{([["jobs", "Jobs"], ["health", "Scan health"]] as const).map(([p, l]) => <a key={p} href={`#/${p}${params.size ? `?${params}` : ""}`} aria-current={tab === p ? "page" : undefined} className={cn("-mb-px border-b-2 border-transparent px-3 py-2 font-medium text-muted hover:text-ink", tab === p && "border-accent text-ink")}>{l}</a>)}</nav>
        {tab === "jobs" && <div className="flex items-center gap-1 pb-1.5">{picked.size > 0 && <Button size="sm" variant="ghost" onClick={() => go(tab, { in: null })}>Clear</Button>}<Button size="sm" variant={picked.size ? "on" : "outline"} onClick={() => setChoosing(true)}><MapPin />{label}</Button></div>}
      </div>
      {tab === "jobs" ? <>
        {counts.failed && <p role="status" className="flex flex-wrap items-center gap-3 rounded-md bg-maybe-soft px-3 py-2 text-maybe">Some of this scan's numbers didn't load.<Button size="sm" onClick={counts.retry}>Try again</Button></p>}
        {!live(scan) ? <p className="rounded-md bg-soft px-3 py-2">Nothing was published in this scan, so the jobs on the site stayed as they were. Choose another scan to see its numbers, or open Scan health.</p>
          : <div className={cn("transition-opacity", counts.loading && "opacity-60")} aria-busy={counts.loading}><JobsTab view={view} details={details} at={key + counts.loading} /></div>}
      </> : <HealthTab view={view} at={key} onPick={(id) => { pick(scans.findIndex((s) => s.id === id)); document.querySelector("main")?.scrollTo({ top: 0 }); }} />}
      <p className="pt-1 pb-4 text-[13px] text-muted">"–" means the number wasn't recorded. Dates and times are where you are, except that a day in the charts is a UTC day. {fmt(scans.length)} scans recorded since {shortDay(dayOf(scans[0]!))}.</p>
    </div>
      <Sheet open={choosing} onClose={() => setChoosing(false)} title="Location" side="right"><div className="px-4"><Facet title="Countries" options={options.options} groups={options.groups} selected={list(params, "in")} onChange={(v) => go(tab, { in: v.join(",") || null })} searchable /></div></Sheet>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<StrictMode><div className="flex h-dvh flex-col overflow-hidden"><Header /><div className="min-h-0 flex-1"><Safe at=""><Dashboard /></Safe></div></div></StrictMode>);
