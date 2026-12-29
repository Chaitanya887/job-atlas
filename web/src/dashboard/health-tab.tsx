import { useLayoutEffect, useMemo, useRef } from "react";
import { sourceName } from "../../../shared/sources.ts";
import type { ScanEntry, ScanSource } from "../../../shared/scans.ts";
import { cn, fmt, when } from "../lib.ts";
import { Key, num, shortDay, signed, Spark, Trend } from "./charts.tsx";
import { CAUSE, causes, causeOf, dayOf, dayState, duration, inRange, minutesOf, RESULT, resultOf, siteState, STATE, stateOf, type Cause, type Day, type State } from "./model.ts";
import { link, Section, StateMark, Table, Tile, type View } from "./parts.tsx";

const RANK: Record<State, number> = { fail: 0, part: 1, none: 2, ok: 3 };
/** One value per day of the range, from the day's last scan that has it. */
function perDay({ scans, scan, range }: View, get: (s: ScanEntry) => number | undefined): Day[] {
  const last = Map.groupBy(inRange(scans, scan, range), dayOf), from = [...last.keys()][0], out: Day[] = [];
  if (from) for (let t = +new Date(from); t <= +new Date(dayOf(scan)); t += 864e5) { const day = new Date(t).toISOString().slice(0, 10); out.push({ day, total: (last.get(day) ?? []).map(get).filter((x) => x !== undefined).at(-1) }); }
  return out;
}

export function HealthTab({ view, at, onPick }: { view: View; at: string; onPick: (id: string) => void }) {
  const { scan } = view, src = scan.sources ?? [], add = (f: (s: ScanSource) => number) => src.reduce((n, s) => n + f(s), 0);
  const read = add((s) => s.read), failed = add((s) => s.failed), states = [...src.map((s) => stateOf(s)), ...(scan.missing ?? []).map(() => "fail" as const)], bad = states.filter((s) => s === "fail").length, part = states.filter((s) => s === "part").length;
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Tile label="Pages checked" value={src.length ? fmt(read) : "–"} note="Hiring pages of companies, and job feeds" />
        <Tile label="Didn't load" value={src.length ? fmt(failed) : "–"} note={read ? `${((failed / read) * 100).toFixed(1)}% of those checked` : undefined} />
        <Tile label="Not reached in time" value={src.length ? fmt(add((s) => s.missed)) : "–"} note="They stay in line for later scans" />
        <Tile label="Sites with a problem" value={src.length ? `${bad + part} of ${states.length}` : "–"} note={bad ? `${bad} failed, ${part} partly` : part ? "Partly failed" : undefined} />
        <Tile label="Time taken" value={duration(minutesOf(scan))} />
      </div>
      <Section at={at} title="Sites" help="Choose a site to see what went wrong there. Pages that no longer exist are normal, so they alone don't count as a problem.">{src.length ? <Sites scan={scan} /> : <Unknown />}</Section>
      <Section at={at} title="Reliability" help="Every site on every day, newest on the right. If a day had several scans, it shows the worst."><Grid view={view} /></Section>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section at={at} title="Why pages failed"><Causes view={view} /></Section>
        <Section at={at} title="Preparation" help="Lists that are refreshed before each scan: sponsors, companies and their hiring pages.">{scan.prepare ? <Prepare view={view} /> : <Unknown />}</Section>
      </div>
      <Section at={at} title="Pages we track" help="Companies' hiring pages by system. Pages with jobs are read most often, quiet ones weekly. Pages that failed three times in a row are tried about once a month.">{scan.pages ? <Pages view={view} /> : <Unknown />}</Section>
      <Section at={at} title="All scans" help="Choose one to see the whole dashboard for that scan."><Scans view={view} onPick={onPick} /></Section>
    </div>
  );
}
const Unknown = () => <p className="text-muted">Not recorded for this scan.</p>;

function Sites({ scan }: { scan: ScanEntry }) {
  const rows = [...scan.sources!, ...(scan.missing ?? []).map((source): ScanSource => ({ source, due: 0, read: 0, failed: 0, missed: 0, found: 0, siteBefore: 0, siteAfter: 0, minutes: 0, finished: false, crash: "it never reported back", errors: [] }))];
  return <Table label="How each site went" rows={rows} id={(r) => r.source} first="state" columns={[
    { key: "name", label: "Site", left: true, value: (r) => sourceName(r.source), show: (r) => sourceName(r.source) },
    { key: "state", label: "Status", left: true, value: (r) => RANK[siteState(scan, r.source)], show: (r) => <StateMark state={siteState(scan, r.source)} /> },
    { key: "read", label: "Checked", value: (r) => r.read, show: (r) => fmt(r.read) },
    { key: "failed", label: "Didn't load", value: (r) => r.failed, show: (r) => (r.failed ? `${fmt(r.failed)} (${r.failed / r.read < 0.01 ? "<1" : Math.round((r.failed / r.read) * 100)}%)` : "0") },
    { key: "missed", label: "Not reached", value: (r) => r.missed, show: (r) => fmt(r.missed) },
    { key: "found", label: "Jobs read", value: (r) => r.found, show: (r) => fmt(r.found) },
    { key: "minutes", label: "Minutes", value: (r) => r.minutes, show: (r) => (r.minutes < 0.1 ? "<0.1" : r.minutes.toFixed(1)) },
  ]} more={(r) => (
    <div className="grid gap-2">
      {r.crash && <p><strong>Stopped early:</strong> {r.crash}</p>}
      {r.errors.map((e) => <div key={e.error}><p><strong>{fmt(e.count)}</strong> {e.count === 1 ? "page" : "pages"}: {e.error}</p><p className="text-muted">{CAUSE[causeOf(e.error)].help} For example: <span className="break-all">{e.examples.join(", ")}</span></p></div>)}
      {r.missed > 0 && <p><strong>{fmt(r.missed)}</strong> pages were still waiting when the time was up.</p>}
      {!!r.textsFailed && <p><strong>{fmt(r.textsFailed)}</strong> of {fmt(r.texts ?? 0)} job descriptions couldn't be opened, so those jobs show less detail.</p>}
      {!r.crash && !r.errors.length && !r.missed && !r.textsFailed && <p>Nothing went wrong here.</p>}
    </div>
  )} />;
}

function Grid({ view: { scans, scan, range } }: { view: View }) {
  const { days, rows } = useMemo(() => {
    const list = inRange(scans, scan, range), by = Map.groupBy(list, dayOf), days: string[] = [];
    if (list.length) for (let t = +new Date(dayOf(list[0]!)); t <= +new Date(dayOf(scan)); t += 864e5) days.push(new Date(t).toISOString().slice(0, 10));
    const names = [...new Set(list.flatMap((s) => [...(s.sources ?? []).map((x) => x.source), ...(s.missing ?? [])]))];
    const rows = names.map((s) => ({ s, cells: days.map((d) => dayState(by.get(d) ?? [], s)) })).sort((a, b) => b.cells.filter((c) => c === "fail").length - a.cells.filter((c) => c === "fail").length || b.cells.filter((c) => c === "part").length - a.cells.filter((c) => c === "part").length || sourceName(a.s).localeCompare(sourceName(b.s)));
    return { days, rows };
  }, [scans, scan, range]);
  const box = useRef<HTMLDivElement>(null);
  // Starts at the newest day, which is on the right.
  useLayoutEffect(() => { if (box.current) box.current.scrollLeft = box.current.scrollWidth; }, [days]);
  if (!rows.length) return <Unknown />;
  return (
    <>
      <p className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">{(Object.keys(STATE) as State[]).map((s) => <StateMark key={s} state={s} />)}</p>
      <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Status of every site on every day" ref={box}>
        <table className="border-separate border-spacing-[2px]"><thead><tr><th className="sticky left-0 z-10 bg-card" />{days.map((d, i) => <th key={d} scope="col" className="h-5 w-5 min-w-5 text-left text-[11px] font-normal text-muted"><span className="sr-only">{shortDay(d)}</span>{(days.length - 1 - i) % 4 === 0 && <span aria-hidden className={cn("block w-5 whitespace-nowrap", i > days.length - 3 && "flex justify-end")}>{shortDay(d)}</span>}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.s}><th scope="row" className="sticky left-0 z-10 max-w-36 truncate bg-card pr-2 text-left font-normal">{sourceName(r.s)}</th>{r.cells.map((c, i) => <td key={days[i]} title={`${sourceName(r.s)}, ${shortDay(days[i]!)}: ${STATE[c].label}`} className={cn("h-5 w-5 rounded-[3px] text-center text-[11px] leading-5 font-bold", STATE[c].tone)}><span aria-hidden>{STATE[c].sign}</span><span className="sr-only">{STATE[c].label}</span></td>)}</tr>)}</tbody></table>
      </div>
    </>
  );
}

function Causes({ view }: { view: View }) {
  const now = causes(view.scan), rows = (Object.keys(CAUSE) as Cause[]).map((c) => ({ c, days: perDay(view, (s) => (s.sources?.length ? causes(s)[c] ?? 0 : undefined)) })).filter((r) => r.days.some((d) => d.total));
  if (!view.scan.sources?.length) return <Unknown />;
  if (!rows.length) return <p className="text-muted">Every page loaded.</p>;
  return <Table label="Why pages failed" rows={rows} id={(r) => r.c} first="-now" more={(r) => <p>{CAUSE[r.c].help}</p>} columns={[
    { key: "name", label: "Cause", left: true, value: (r) => CAUSE[r.c].label, show: (r) => CAUSE[r.c].label },
    { key: "now", label: "Pages", value: (r) => now[r.c] ?? 0, show: (r) => fmt(now[r.c] ?? 0) },
    { key: "trend", label: "Trend", show: (r) => <Spark days={r.days} className="ml-auto" /> },
  ]} />;
}

function Prepare({ view: { scans, scan } }: { view: View }) {
  const worked = (name: string) => scans.filter((s) => s.at <= scan.at && s.prepare?.some((p) => p.name === name && p.ok)).at(-1);
  return <Table label="Preparation steps" rows={scan.prepare!} id={(r) => r.name} first="ok" columns={[
    { key: "name", label: "List", left: true, value: (r) => r.name, show: (r) => r.name },
    { key: "ok", label: "Status", left: true, value: (r) => (r.ok ? 1 : 0), show: (r) => <StateMark state={r.ok ? "ok" : "fail"} /> },
    { key: "result", label: "Result", left: true, show: (r) => <span className="block min-w-32 text-muted">{(r.result ?? "").replace(/^so /, "")}</span> },
    { key: "last", label: "Last worked", value: (r) => worked(r.name)?.at, show: (r) => { const w = worked(r.name); return w ? shortDay(dayOf(w)) : "Never so far"; } },
  ]} />;
}

const PARTS = [["With jobs", "bg-c1", 0], ["Never read", "bg-c2", 3], ["Quiet", "bg-c3", 1], ["Not loading", "bg-c4", 2]] as const;
function Pages({ view }: { view: View }) {
  const all = Object.entries(view.scan.pages!).map(([s, n]) => ({ s, n, sum: n.reduce((a, b) => a + b, 0) })), rows = all.filter((r) => r.sum > 1), single = all.length - rows.length, max = Math.max(1, ...rows.map((r) => r.sum));
  const waiting = perDay(view, (s) => s.pages && Object.values(s.pages).reduce((n, p) => n + p[3], 0)), left = waiting.at(-1)?.total ?? 0;
  return (
    <div className="grid gap-x-8 gap-y-5 lg:grid-cols-[2fr_1fr]">
      <div className="min-w-0">
        <p className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">{PARTS.map(([l, c]) => <Key key={l} c={c}>{l}</Key>)}</p>
        <Table label="Pages per hiring system" rows={rows} id={(r) => r.s} first="-sum" columns={[
          { key: "name", label: "System", left: true, value: (r) => sourceName(r.s), show: (r) => <span className="block min-w-32">{sourceName(r.s)}<span aria-hidden className="mt-1 flex h-2 gap-[2px]" style={{ width: `${Math.max(3, (r.sum / max) * 100)}%` }}>{PARTS.map(([l, c, i]) => r.n[i] > 0 && <span key={l} className={cn("min-w-px first:rounded-l-full last:rounded-r-full", c)} style={{ flexGrow: r.n[i], flexBasis: 0 }} />)}</span></span> },
          { key: "sum", label: "Pages", value: (r) => r.sum, show: (r) => <strong className="font-semibold">{fmt(r.sum)}</strong> },
          ...PARTS.map(([l, , i]) => ({ key: `p${i}`, label: l, value: (r: (typeof rows)[number]) => r.n[i], show: (r: (typeof rows)[number]) => fmt(r.n[i]) })),
        ]} />
        {single > 0 && <p className="mt-2 text-xs text-muted">Not listed: {single} sites that are read as one page.</p>}
      </div>
      <div className="min-w-0"><h3 className="font-medium">Pages never read yet: {num(left)}</h3><p className="mb-1 text-[13px] text-muted">New companies waiting for their first visit. This should go down.</p><Trend days={waiting} label="Pages never read per day" unit="pages" height={150} /></div>
    </div>
  );
}

function Scans({ view: { scans, scan }, onPick }: { view: View; onPick: (id: string) => void }) {
  return <Table label="All scans" rows={scans} id={(r) => r.id} first="-at" limit={14} selected={scan.id} columns={[
    { key: "at", label: "Finished", left: true, value: (r) => r.at, show: (r) => <button type="button" onClick={() => onPick(r.id)} className={cn("text-left whitespace-nowrap", link)}>{when(r.at)}</button> },
    { key: "result", label: "Result", left: true, value: (r) => resultOf(r), show: (r) => <Outcome scan={r} /> },
    { key: "added", label: "Added", value: (r) => r.added, show: (r) => signed(r.added) },
    { key: "removed", label: "Removed", value: (r) => r.removed, show: (r) => (r.removed === undefined ? "–" : signed(-r.removed)) },
    { key: "jobs", label: "Jobs", value: (r) => r.jobsAfter || undefined, show: (r) => num(r.jobsAfter || undefined) },
    { key: "time", label: "Took", value: (r) => minutesOf(r), show: (r) => duration(minutesOf(r)) },
  ]} />;
}
const TONE: Record<ReturnType<typeof resultOf>, State> = { ok: "ok", look: "part", site: "part", none: "fail" };
export const Outcome = ({ scan }: { scan: ScanEntry }) => { const r = resultOf(scan), t = STATE[TONE[r]]; return <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><span aria-hidden className={cn("grid size-[18px] shrink-0 place-items-center rounded text-xs font-bold", t.tone)}>{t.sign}</span>{RESULT[r]}</span>; };
