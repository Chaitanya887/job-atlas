import { useMemo } from "react";
import { sourceName } from "../../../shared/sources.ts";
import { companiesIn, hiringIn, split, total, type Dim, type ScanCounts } from "../../../shared/scans.ts";
import { continentOf, CONTINENTS, countryName, fmt, LEVEL, REMOTE, ROLE, VISA } from "../lib.ts";
import { Bars, Changes, num, shortDay, signed, Spark, Trend } from "./charts.tsx";
import { byCountry, changesOf, daily, dayOf, jobsOf, rise, type Day } from "./model.ts";
import { link, Section, Table, Tile, type View } from "./parts.tsx";

const LANG: Record<string, string> = { english: "English is enough", plus: "Another language helps", needed: "Another language needed", unknown: "Not known" };
const sum = (x: Record<string, [number, number, number]>, keys: string[], i = 0) => keys.reduce((n, k) => n + (x[k]?.[i] ?? 0), 0);
const INDIA = ["worldwide", "asia", "india"], LIKELY = ["stated", "sponsor", "past"], ENGLISH = ["english", "plus"];

export interface Details { now?: ScanCounts; /** the scan before, and the first of the time range, when they have counts */ before?: { day: string; counts: ScanCounts }; start?: { day: string; counts: ScanCounts } }
export function JobsTab({ view, details, at }: { view: View; details: Details; at: string }) {
  const { scans, scan, range, picked } = view, { now, before, start } = details;
  const days = useMemo(() => daily(scans, scan, range, picked), [scans, scan, range, picked]);
  const earlier = scans.filter((s) => s.at < scan.at && s.jobsAfter).at(-1), was = earlier && jobsOf(earlier, picked), is = jobsOf(scan, picked), moved = changesOf(scan, picked);
  const count = (c: ScanCounts, dim: Dim, keys: string[]) => sum(split(c.places, dim, picked), keys);
  const since = before && `since ${shortDay(before.day)}`, last7 = (pick: (d: Day) => number | undefined) => days.map((d) => ({ day: d.day, total: pick(d) }));
  const tile = (label: string, get: (c: ScanCounts) => number, note?: string) => { const v = now && get(now), d = v !== undefined && before ? v - get(before.counts) : undefined; return <Tile label={label} value={num(v)} change={d === undefined ? undefined : `${signed(d)} ${since}`} good={d ? d > 0 : undefined} note={note} />; };
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Tile label="Jobs on the site" value={num(is)} change={is !== undefined && was !== undefined ? `${signed(is - was)} since ${shortDay(dayOf(earlier!))}` : undefined} good={is !== undefined && was !== undefined && is !== was ? is > was : undefined}><Spark days={days} className="mt-1.5 w-full" /></Tile>
        <Tile label="Added in this scan" value={moved ? signed(moved.added) : "–"} note={moved ? undefined : "Not recorded"}><Spark days={last7((d) => d.added)} className="mt-1.5 w-full" /></Tile>
        <Tile label="Removed in this scan" value={moved ? signed(-moved.removed) : "–"} note={moved ? undefined : "Not recorded"}><Spark days={last7((d) => d.removed)} className="mt-1.5 w-full" /></Tile>
        {tile("Remote, open to India", (c) => count(c, "remote", INDIA))}
        {tile("Visa likely", (c) => count(c, "visa", LIKELY), "In the ad, or a known or past sponsor")}
        {tile("English is enough", (c) => count(c, "lang", ENGLISH))}
        {tile("Companies hiring", (c) => companiesIn(c, picked))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section at={at} title="Added and removed" help="Per day. A day without a scan stays empty."><Changes days={days} /></Section>
        <Section at={at} title="Jobs on the site" help="The scale doesn't start at zero, so small changes are visible."><Trend days={days} label="Jobs on the site per day" /></Section>
      </div>
      <Section at={at} title="Where the jobs are" help="A job open in two countries is listed under both, so the rows can add up to more than the total."><Places view={view} /></Section>
      <Section at={at} title="What kind of jobs" help="All open jobs, with the new ones from this scan beside them.">{now ? <Kinds now={now} picked={picked} /> : <Unknown />}</Section>
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Section at={at} title="Where they came from" help="The sites and hiring systems these jobs were read from.">{now ? <Sources now={now} start={start} picked={picked} /> : <Unknown />}</Section>
        <Section at={at} title="Who's hiring now" help="Companies that added most jobs in this scan.">{now?.changes ? <Hiring now={now} picked={picked} /> : <Unknown />}</Section>
      </div>
    </div>
  );
}
const Unknown = () => <p className="text-muted">Not recorded for this scan.</p>;

interface Place { cc: string; jobs: number; added?: number; removed?: number; change?: number; days: Day[] }
function Places({ view: { scans, scan, range, picked } }: { view: View }) {
  const { continents, rows } = useMemo(() => {
    const codes = byCountry(scan.places ?? {}), of = (set: Set<string>) => { const days = daily(scans, scan, range, set); return { days, change: rise(days) }; };
    const groups = [...CONTINENTS.map((k) => ({ name: k as string, codes: codes.filter((c) => continentOf(c) === k) })), { name: "Remote, no country", codes: codes.filter((c) => !continentOf(c)) }].map((g) => ({ ...g, codes: picked.size ? g.codes.filter((c) => picked.has(c)) : g.codes })).filter((g) => g.codes.length);
    return {
      continents: groups.map((g) => { const set = new Set(g.codes); return { ...g, jobs: total(scan.places!, set)[0], ...of(set) }; }),
      rows: codes.filter((c) => !picked.size || picked.has(c)).map((cc): Place => { const set = new Set([cc]), [jobs, added, removed] = total(scan.places!, set); return { cc, jobs, ...(scan.changes && { added, removed }), ...of(set) }; }),
    };
  }, [scans, scan, range, picked]);
  if (!scan.places) return <Unknown />;
  const movers = rows.filter((r) => r.change), up = movers.filter((r) => r.change! > 0).sort((a, b) => b.change! - a.change!).slice(0, 3), down = movers.filter((r) => r.change! < 0).sort((a, b) => a.change! - b.change!).slice(0, 3);
  const first = shortDay(rows[0]?.days[0]?.day ?? dayOf(scan)), names = (xs: Place[]) => xs.map((r) => `${countryName(r.cc)} (${signed(r.change)})`).join(", ");
  return (
    <>
      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">{continents.map((c) => <div key={c.name} className="min-w-0"><p className="flex items-baseline gap-2"><strong className="font-semibold">{c.name}</strong><span className="tabular-nums">{fmt(c.jobs)}</span><span className="text-[13px] text-muted">{c.change === undefined ? "" : signed(c.change)}</span></p><Trend days={c.days} label={`Jobs in ${c.name} per day`} height={110} /></div>)}</div>
      {continents.length > 1 && <p className="mt-1 text-xs text-muted">Each chart has its own scale.</p>}
      {(up.length > 0 || down.length > 0) && <p className="mt-4">{up.length > 0 && <>Grew most since {first}: {names(up)}. </>}{down.length > 0 && <>Fell most: {names(down)}.</>}</p>}
      <div className="mt-3"><Table label="Jobs per country" rows={rows} id={(r) => r.cc} first="-jobs" limit={15} columns={[
        { key: "name", label: "Country", left: true, value: (r) => countryName(r.cc), show: (r) => <a className="hover:text-accent hover:underline" href={`../#/jobs?country=${r.cc}`}>{countryName(r.cc)}</a> },
        { key: "jobs", label: "Jobs", value: (r) => r.jobs, show: (r) => <strong className="font-semibold">{fmt(r.jobs)}</strong> },
        { key: "added", label: "Added", value: (r) => r.added, show: (r) => signed(r.added) },
        { key: "removed", label: "Removed", value: (r) => r.removed, show: (r) => (r.removed === undefined ? "–" : signed(-r.removed)) },
        { key: "change", label: `Since ${first}`, value: (r) => r.change, show: (r) => signed(r.change) },
        { key: "trend", label: "Trend", show: (r) => <Spark days={r.days} className="ml-auto" /> },
      ]} /></div>
    </>
  );
}

function Kinds({ now, picked }: { now: ScanCounts; picked: Set<string> }) {
  const rows = (dim: Dim, names: Record<string, string | { label: string; help?: string }>, keep = false) => {
    const x = split(now.places, dim, picked), list = [...new Set([...Object.keys(names), ...Object.keys(x)])].map((k) => { const n = names[k]; return { key: k, label: typeof n === "string" ? n : n?.label ?? k, help: typeof n === "object" ? n.help : undefined, value: x[k]?.[0] ?? 0, added: now.changes ? x[k]?.[1] ?? 0 : undefined }; });
    return keep ? list : list.sort((a, b) => b.value - a.value);
  };
  const block = (title: string, el: React.ReactNode) => <div className="min-w-0"><h3 className="mb-1 font-medium">{title}</h3>{el}</div>;
  return (
    <div className="grid gap-x-8 gap-y-6 md:grid-cols-2 xl:grid-cols-3">
      {block("Role", <Bars rows={rows("role", ROLE)} />)}
      <div className="grid content-start gap-6">{block("Level", <Bars rows={rows("level", LEVEL, true)} />)}{block("Language", <Bars rows={rows("lang", LANG, true)} />)}</div>
      <div className="grid content-start gap-6">{block("Visa", <Bars rows={rows("visa", VISA, true)} />)}{block("Who may take the remote jobs", <Bars rows={rows("remote", REMOTE, true)} note="Remote jobs only." />)}</div>
    </div>
  );
}

function Sources({ now, start, picked }: { now: ScanCounts; start?: Details["start"]; picked: Set<string> }) {
  const x = split(now.places, "site", picked), old = start && split(start.counts.places, "site", picked);
  const rows = Object.entries(x).map(([s, [jobs, added, removed]]) => ({ s, jobs, added: now.changes ? added : undefined, removed: now.changes ? removed : undefined, change: old && jobs - (old[s]?.[0] ?? 0) }));
  return <Table label="Jobs per site" rows={rows} id={(r) => r.s} first="-jobs" limit={12} columns={[
    { key: "name", label: "Site", left: true, value: (r) => sourceName(r.s), show: (r) => sourceName(r.s) },
    { key: "jobs", label: "Jobs", value: (r) => r.jobs, show: (r) => <strong className="font-semibold">{fmt(r.jobs)}</strong> },
    { key: "added", label: "Added", value: (r) => r.added, show: (r) => signed(r.added) },
    { key: "removed", label: "Removed", value: (r) => r.removed, show: (r) => (r.removed === undefined ? "–" : signed(-r.removed)) },
    { key: "change", label: start ? `Since ${shortDay(start.day)}` : "Change", value: (r) => r.change, show: (r) => signed(r.change) },
  ]} />;
}
function Hiring({ now, picked }: { now: ScanCounts; picked: Set<string> }) {
  const top = hiringIn(now, picked);
  if (!top.length) return <p className="text-muted">No new jobs here in this scan.</p>;
  return <ol className="divide-y">{top.map((c) => <li key={c.id} className="flex gap-3 py-1.5"><a className={`min-w-0 flex-1 truncate ${link} no-underline hover:underline`} href={`../#/company/${encodeURIComponent(c.id)}`}>{c.name}</a><span className="tabular-nums">+{fmt(c.jobs)}</span></li>)}</ol>;
}
