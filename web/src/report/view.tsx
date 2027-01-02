import type { ReactNode } from "react";
import { companiesIn, live, type NewJob, type ScanCounts, type ScanEntry } from "../../../shared/scans.ts";
import { sourceName } from "../../../shared/sources.ts";
import { cn, fmt, overdue, place, useMedia, when } from "../lib.ts";
import { VisaBadge } from "../ui.tsx";
import { num, shortDay, signed } from "../dashboard/charts.tsx";
import { dayOf, duration, minutesOf, pagesOf, siteState, STATE, type State } from "../dashboard/model.ts";
import { Attention, link, REPO, ScanLinks, Section, Table } from "../dashboard/parts.tsx";
import { ages, countries, headline, nextReport, numbers, offers, summary, todo, usual, waiting } from "./report.ts";

const TONE = { good: ["✓", "bg-yes-soft text-yes"], look: ["!", "bg-maybe-soft text-maybe"], bad: ["✕", "bg-no-soft text-no"] } as const;
const ANSWER = { No: "text-yes", "Not yet": "text-maybe", Yes: "text-no" } as const;
/** Rounded up to five minutes, because it is only a guide. */
const clock = (d: Date) => new Date(Math.ceil(+d / 3e5) * 3e5).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true });
const Note = ({ children }: { children: ReactNode }) => <p className="text-[13px] text-muted">{children}</p>;
const ALL = new Set<string>();
/** Reasons that come from the job site rather than the ad's text, so they aren't shown as a quote. */
const OURS = /^(?:TokyoDev says|The employer told) /;

function Next({ scans, scan }: { scans: ScanEntry[]; scan: ScanEntry }) {
  const { at, state } = nextReport(scans, scan);
  return <p className={cn("text-[13px]", state === "later" ? "text-muted" : "font-medium text-maybe")}>{state === "later" ? `The next report comes ${at.toDateString() === new Date().toDateString() ? "today" : "tomorrow"} at about ${clock(at)}.` : state === "running" ? `Today's scan should be running now. Its report comes at about ${clock(at)}.` : `Today's report was expected at about ${clock(at)}, so the scan is late. If the timer didn't start it, a backup does later today. This is the report before.`}</p>;
}

function Added({ scans, scan, counts }: { scans: ScanEntry[]; scan: ScanEntry; counts?: ScanCounts }) {
  const byAge = ages(counts), what = offers(counts), all = scan.added!, compare = usual(scans, scan), max = Math.max(1, ...(byAge ?? []).map((x) => x.jobs));
  return (
    <div className="grid gap-4">
      {compare && <p>{compare}</p>}
      <div><h3 className="font-medium">When they were posted</h3>
        {byAge ? <><table className="mt-1 w-full tabular-nums"><tbody>{byAge.map((x) => <tr key={x.key}><th scope="row" className="w-44 py-1 pr-3 text-left font-normal">{x.label}</th><td><span aria-hidden className="block h-2.5 rounded-r-[4px] bg-c1" style={{ width: `${Math.max(x.jobs ? 0.6 : 0, (x.jobs / max) * 100)}%` }} /></td><td className="w-14 text-right font-medium">{fmt(x.jobs)}</td></tr>)}</tbody></table>
          <Note>Added means new to this website, which isn't always newly posted. When a hiring page is read for the first time, its older ads are added too.</Note></>
          : <Note>Not recorded for this scan. Added means new to this website, so some of these ads can be older.</Note>}
      </div>
      {what && all > 0 && <div><h3 className="font-medium">What they offer</h3><dl className="mt-1 divide-y">{what.map((x) => <div key={x.label} className="flex items-baseline justify-between gap-4 py-1.5"><dt className="min-w-0">{x.label}{x.help && <span className="block text-[13px] text-muted">{x.help}</span>}</dt><dd className="shrink-0 tabular-nums"><strong className="font-semibold">{fmt(x.jobs)}</strong> <span className="text-[13px] text-muted">of {fmt(all)}</span></dd></div>)}</dl></div>}
    </div>
  );
}
function Picks({ list }: { list: NewJob[] }) {
  return (
    <>
      <Note>{list.length ? `Added in this scan, posted within the last week, in English, and either the ad offers a visa or the company is a known sponsor.${list.length < 5 ? ` Only ${list.length} matched this time.` : ""} Under each job is the reason it's here, so you can judge it yourself.` : "No added job matched this time: posted within the last week, in English, and with a visa in the ad or a known sponsor."}</Note>
      <ul className="mt-2 divide-y">{list.map((j) => { const at = place(j); return (
        <li key={j.url} className="py-2">
          <div className="flex items-start justify-between gap-3"><a className={`min-w-0 font-medium break-words ${link} no-underline hover:underline`} href={j.url} target="_blank" rel="noopener noreferrer">{j.title}</a><span className="shrink-0"><VisaBadge visa={{ s: j.visa }} /></span></div>
          <p className="text-[13px] break-words text-muted">{j.company} · {at.slice(0, 3).join("; ")}{at.length > 3 && ` and ${at.length - 3} more`} · posted {shortDay(j.posted)}</p>
          {j.proof && <p className="mt-0.5 text-[13px] break-words">{j.visa === "stated" ? <>{OURS.test(j.proof) ? j.proof : `The ad says: “${j.proof}”`}</> : <>On this list: {j.proof}</>}</p>}
        </li>); })}</ul>
      <p className="mt-2"><a className={link} href="../#/jobs?visa=stated,sponsor">See all jobs with these visa signs</a></p>
    </>
  );
}

/** Added and removed as two bars on one scale, so the busiest rows stand out. */
const Pair = ({ added = 0, removed = 0, max }: { added?: number; removed?: number; max: number }) => {
  const bar = (x: number, tone: string) => <span className={cn("block h-1.5 rounded-r-[3px]", tone)} style={{ width: `${Math.max(x ? 2 : 0, (x / max) * 100)}%` }} />;
  return <span aria-hidden className="my-1 grid w-full max-w-36 gap-0.5 sm:my-0 sm:w-36">{bar(added, "bg-c1")}{bar(removed, "bg-c2")}</span>;
};
const Legend = () => <p className="mb-2 flex gap-4 text-[13px] text-muted">{([["Added", "bg-c1"], ["Removed", "bg-c2"]] as const).map(([name, tone]) => <span key={name} className="inline-flex items-center gap-1.5"><span aria-hidden className={cn("size-2.5 rounded-[3px]", tone)} />{name}</span>)}</p>;
const RESULT: Record<State, string> = { ok: "Read", part: "Partly read", fail: "Failed", none: "Not run" };
const Mark = ({ state: s, brief }: { state: State; brief?: boolean }) => <span className="inline-flex items-center gap-1.5"><span aria-hidden className={cn("grid size-[18px] shrink-0 place-items-center rounded text-xs font-bold", STATE[s].tone)}>{STATE[s].sign}</span><span className={brief ? "sr-only" : undefined}>{RESULT[s]}</span></span>;
const minus = (x?: number) => (x === undefined ? "–" : signed(-x));

function Countries({ scans, scan, counts }: { scans: ScanEntry[]; scan: ScanEntry; counts?: ScanCounts }) {
  const { rows, all, moved } = countries(scans, scan, counts), max = Math.max(1, ...rows.flatMap((r) => [r.added ?? 0, r.removed ?? 0])), wide = useMedia("(min-width: 640px)");
  return (
    <>
      <p className="mb-2">{moved === undefined ? "This scan didn't record what was added and removed." : `${moved} of ${all} countries had jobs added or removed.${moved < all ? ` The other ${all - moved} stayed the same.` : ""}`}</p>
      {moved !== undefined && <Legend />}
      <Table label="Countries" rows={rows} id={(r) => r.cc} first={moved === undefined ? "-jobs" : "-added"} limit={10} columns={[
        { key: "name", label: "Country", left: true, value: (r) => r.name, show: (r) => <><a className="hover:text-accent hover:underline" href={`../#/jobs?country=${r.cc}`}>{r.name}</a>{!wide && moved !== undefined && <Pair added={r.added} removed={r.removed} max={max} />}{!!r.top?.length && <span className="block text-xs break-words text-muted">Most from {r.top.slice(0, wide ? 3 : 1).join(", ")}</span>}</> },
        ...(moved === undefined || !wide ? [] : [{ key: "bars", label: "", left: true, show: (r: (typeof rows)[number]) => <Pair added={r.added} removed={r.removed} max={max} /> }]),
        { key: "added", label: "Added", value: (r) => r.added, show: (r) => signed(r.added) },
        { key: "removed", label: "Removed", value: (r) => r.removed, show: (r) => minus(r.removed) },
        { key: "jobs", label: "Jobs now", value: (r) => r.jobs, show: (r) => <strong className="font-semibold">{fmt(r.jobs)}</strong> },
      ]} />
      <div className="mt-2"><Note>A job open in several countries counts in each, so these add up to more than the total. “Remote, no country” is for remote jobs that name none.</Note></div>
    </>
  );
}

function Sites({ scan }: { scan: ScanEntry }) {
  const rows = scan.sources!, known = rows.some((r) => r.added !== undefined), wide = useMedia("(min-width: 640px)");
  return (
    <Table label="Job sites" rows={rows} id={(r) => r.source} first={known ? "-added" : "-jobs"} limit={8} columns={[
      { key: "name", label: "Site", left: true, value: (r) => sourceName(r.source), show: (r) => <><span className="[overflow-wrap:anywhere]">{sourceName(r.source)}</span><span className="mt-0.5 flex items-start gap-1.5 text-xs text-muted">{!wide && <Mark state={siteState(scan, r.source)} brief />}<span>{fmt(r.read - r.failed)} of {fmt(r.due)} {r.due === 1 ? "page" : "pages"} read</span></span></> },
      ...(wide ? [{ key: "state", label: "Result", left: true, value: (r: (typeof rows)[number]) => siteState(scan, r.source), show: (r: (typeof rows)[number]) => <Mark state={siteState(scan, r.source)} /> }] : []),
      { key: "added", label: "Added", value: (r) => r.added, show: (r) => signed(r.added) },
      { key: "removed", label: "Removed", value: (r) => r.removed, show: (r) => minus(r.removed) },
      { key: "jobs", label: "Jobs now", value: (r) => r.siteAfter, show: (r) => <strong className="font-semibold">{fmt(r.siteAfter)}</strong> },
    ]} />
  );
}

/** Every page the scan set out to read, and what became of it. */
function Loaded({ scan }: { scan: ScanEntry }) {
  const p = pagesOf(scan), part = (x: number) => `${Math.max(0.5, (x / p.due) * 100)}%`, other = p.failed - p.gone;
  if (!p.due) return null;
  const rows = [["bg-c1", "Read", p.loaded, ""], ["bg-c2", "Didn't load", p.failed, p.failed ? (p.gone ? `${fmt(p.gone)} ${p.gone === 1 ? "is a page" : "are pages"} the company closed or moved.${other ? ` The other ${fmt(other)} are tried again in later scans.` : ""}` : "They are tried again in later scans.") : ""], ["bg-c4", "Not reached in time", p.missed, p.missed ? "They stay in line for the next scans." : ""]] as const;
  return (
    <div className="mb-4">
      <div aria-hidden className="flex h-3 gap-0.5 overflow-hidden rounded-[4px]">{rows.map(([tone, name, x]) => x > 0 && <span key={name} className={tone} style={{ width: part(x) }} />)}</div>
      <dl className="mt-2 grid gap-1.5">{rows.map(([tone, name, x, note]) => <div key={name} className="flex items-baseline gap-2"><span aria-hidden className={cn("size-2.5 shrink-0 rounded-[3px]", tone)} /><dt className="min-w-0 flex-1">{name}{note && <span className="block text-[13px] text-muted">{note}</span>}</dt><dd className="tabular-nums"><strong className="font-semibold">{fmt(x)}</strong> <span className="text-[13px] text-muted">{x === 1 ? "page" : "pages"}</span></dd></div>)}</dl>
    </div>
  );
}

export function Report({ scans, scan, newest, counts, before, loading, at }: { scans: ScanEntry[]; scan: ScanEntry; newest: boolean; counts?: ScanCounts; /** the scan before */ before?: ScanCounts; loading: boolean; at: string }) {
  const late = newest && overdue(scan.at), head = headline(scan, late), act = newest ? todo(scans, scan, late) : undefined, ok = live(scan);
  const hiring = counts && companiesIn(counts, ALL), queue = waiting(scans, scan);
  const last = scans.filter((s) => s.at < scan.at && live(s)).at(-1);
  return (
    <article aria-label="Daily report" aria-busy={loading} className="grid gap-4">
      <section aria-label="Result" className="rounded-lg border bg-card p-4">
        <h2 className="flex items-center gap-2.5 text-lg font-semibold"><span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded text-sm font-bold", TONE[head.tone][1])}>{TONE[head.tone][0]}</span>{head.text}</h2>
        {!loading && <p className="mt-2 text-[15px] leading-relaxed">{summary(scan, hiring)}</p>}
        {act && <div className="mt-3 rounded-md bg-soft px-3 py-2.5"><h3 className="font-semibold">Do you need to do anything? <span className={ANSWER[act.answer]}>{act.answer}.</span></h3><p className="mt-0.5 break-words">{act.text}{act.open && <> <a className={link} href={`${REPO}/actions/workflows/daily.yml`}>Start a scan on GitHub</a></>}</p></div>}
        <div className="mt-3"><Note>{late ? "The last scan finished" : "Finished"} {when(scan.at)}{scan.start && <>, and took {duration(minutesOf(scan))}</>}.{scan.full && " It was a full scan of every page."}</Note>{newest && !late && <Next scans={scans} scan={scan} />}</div>
      </section>
      <Section at={at} title="The numbers">
        {ok ? <><dl className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">{numbers(scans, scan, hiring, before && companiesIn(before, ALL)).map((x) => <div key={x.label}><dt className="text-[13px] font-medium">{x.label}</dt><dd><span className="block text-2xl font-semibold tabular-nums">{num(x.value)}</span><span className="block text-xs text-muted">{x.change !== undefined && <>{signed(x.change)} since the scan before. </>}{x.help}</span></dd></div>)}</dl>
          <div className="mt-3"><Note>The Jobs page starts with fewer, because at first it hides ads older than 3 months, jobs that need another language, and paid online tasks.</Note></div></>
          : <p>Nothing changed on the site.{last && ` It still has the ${num(last.jobsAfter)} jobs from ${shortDay(dayOf(last))}.`}</p>}
      </Section>
      {ok && scan.added !== undefined && <Section at={at} title={`The ${fmt(scan.added)} added jobs`}><Added scans={scans} scan={scan} counts={counts} /></Section>}
      {ok && <Section at={at} title="New jobs worth a look">{counts?.picks ? <Picks list={counts.picks} /> : <p className="text-muted">{loading ? "Loading…" : scan.lost?.length ? "The list couldn't be made for this scan." : scan.file && !counts ? "These didn't load." : "This scan is from before new jobs were listed here."}</p>}</Section>}
      {ok && scan.places && <Section at={at} title="Country by country"><Countries scans={scans} scan={scan} counts={counts} /></Section>}
      {!!scan.sources?.length && <Section at={at} title="Site by site" help="The job sites and hiring systems that were read, and what came from each."><Sites scan={scan} /></Section>}
      <Section at={at} title="Problems">{!!scan.sources?.length && <Loaded scan={scan} />}<Attention scans={scans} scan={scan} />{queue.length > 0 && <div className="mt-4"><h3 className="font-medium">Still catching up</h3><ul className="mt-1 grid list-disc gap-1.5 pl-5">{queue.map((x) => <li key={x}>{x}</li>)}</ul></div>}</Section>
      <div><a className={link} href={`../dashboard/#/jobs?scan=${encodeURIComponent(scan.id)}`}>Charts and details of this scan</a><ScanLinks scan={scan} /></div>
    </article>
  );
}
