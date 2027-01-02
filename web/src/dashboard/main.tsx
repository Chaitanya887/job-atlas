import { MapPin } from "lucide-react";
import { StrictMode, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { live, total, type ScanEntry } from "../../../shared/scans.ts";
import "../index.css";
import { cn, continentOf, CONTINENTS, countPicks, countryName, countryOptions, fmt, list, overdue, setParams, useRoute, when } from "../lib.ts";
import { Button, Facet, Sheet } from "../ui.tsx";
import { shortDay } from "./charts.tsx";
import { HealthTab, Outcome } from "./health-tab.tsx";
import { JobsTab, type Details } from "./jobs-tab.tsx";
import { byCountry, dayOf, duration, inRange, minutesOf, nextScan } from "./model.ts";
import { Attention, link, REPO, Safe, ScanLinks, Section } from "./parts.tsx";
import { Header, NoScans, ScanPicker, useCounts, useIndex } from "./shell.tsx";

const RANGES = [7, 30, 90];
const clock = (d: Date | string) => new Date(d).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true });

function Status({ scan, newest }: { scan: ScanEntry; newest: boolean }) {
  const late = newest && overdue(scan.at), next = nextScan(), day = dayOf(scan);
  return (
    <Section at={scan.id} title={late ? "The daily scan is overdue" : newest ? "Latest scan" : `Scan of ${shortDay(day)}`} className={late ? "border-maybe" : undefined}>
      {late && <p className="mb-2 font-medium text-maybe">The last scan finished {when(scan.at)}, and none has reported since. The jobs on the site are from then. You can <a className={link} href={`${REPO}/actions/workflows/daily.yml`}>start one on GitHub</a>.</p>}
      <p className="text-lg font-semibold"><Outcome scan={scan} /></p>
      <p className="mt-1">{scan.start ? <>Started {when(scan.start)}, finished {dayOf({ at: scan.start }) === day ? clock(scan.at) : when(scan.at)}, took {duration(minutesOf(scan))}.</> : <>Finished {when(scan.at)}.</>}{scan.full && " This was a full scan of every page."}{newest && !late && <> The next one starts at about {clock(next)}.</>}</p>
      <ScanLinks scan={scan} />
    </Section>
  );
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

  if (!scans || !scan) return <NoScans index={index} what="dashboard" />;
  const key = [scan.id, range, places, tab].join("|"), view = { scans, scan, range, picked };
  return (
    <main className="relative h-full overflow-y-auto"><div className="mx-auto grid max-w-7xl gap-4 px-4 py-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <ScanPicker scans={scans} i={i} onPick={pick} />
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
// The report was a tab here for a day.
if (location.hash.startsWith("#/report")) location.replace(`../report/${location.hash.replace("/report", "/")}`);
createRoot(document.getElementById("root")!).render(<StrictMode><div className="flex h-dvh flex-col overflow-hidden"><Header title="Dashboard" /><div className="min-h-0 flex-1"><Safe at=""><Dashboard /></Safe></div></div></StrictMode>);
