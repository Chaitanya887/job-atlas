import { live, type NewJob, type ScanCounts, type ScanEntry } from "../../../shared/scans.ts";
import { sourceName } from "../../../shared/sources.ts";
import { cn, fmt, overdue, place, when } from "../lib.ts";
import { VisaBadge } from "../ui.tsx";
import { num, shortDay, signed } from "../dashboard/charts.tsx";
import { dayOf, duration, minutesOf, problems } from "../dashboard/model.ts";
import { Attention, link, REPO, ScanLinks, Section, Table } from "../dashboard/parts.tsx";
import { changed, countries, headline, nextReport, numbers, todo, waiting } from "./report.ts";

const TONE = { good: ["✓", "bg-yes-soft text-yes"], look: ["!", "bg-maybe-soft text-maybe"], bad: ["✕", "bg-no-soft text-no"] } as const;
const ANSWER = { No: "text-yes", "Not yet": "text-maybe", Yes: "text-no" } as const;
const PAGE = { scan: ["daily.yml", "Start a scan on GitHub"], site: ["site.yml", "Open “Publish site” on GitHub"] } as const;
/** Rounded up to five minutes, because it is only a guide. */
const clock = (d: Date) => new Date(Math.ceil(+d / 3e5) * 3e5).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true });
const Lines = ({ list }: { list: string[] }) => <ul className="grid list-disc gap-1.5 pl-5">{list.map((x) => <li key={x} className="break-words">{x}</li>)}</ul>;

function Next({ scans, scan }: { scans: ScanEntry[]; scan: ScanEntry }) {
  const { at, state } = nextReport(scans, scan);
  return <p className={cn("mt-1", state === "later" ? "text-muted" : "font-medium text-maybe")}>{state === "later" ? `The next report comes ${at.toDateString() === new Date().toDateString() ? "today" : "tomorrow"} at about ${clock(at)}.` : state === "running" ? `Today's scan should be running now. Its report comes at about ${clock(at)}.` : `Today's report was expected at about ${clock(at)}, so the scan is late. This is the one before.`}</p>;
}
function Picks({ list }: { list: NewJob[] }) {
  return (
    <>
      <p className="mb-2 text-[13px] text-muted">{list.length ? `New in this scan, posted within the last week, in English, and with good visa signs.${list.length < 5 ? ` Only ${list.length} matched this time.` : ""}` : "No new job matched this time: posted within the last week, in English, and with good visa signs."}</p>
      <ul className="divide-y">{list.map((j) => { const at = place(j); return (
        <li key={j.url} className="py-2">
          <div className="flex items-start justify-between gap-3"><a className={`min-w-0 font-medium break-words ${link} no-underline hover:underline`} href={j.url} target="_blank" rel="noopener noreferrer">{j.title}</a><span className="shrink-0"><VisaBadge visa={{ s: j.visa }} /></span></div>
          <p className="text-[13px] break-words text-muted">{j.company} · {at.slice(0, 3).join("; ")}{at.length > 3 && ` and ${at.length - 3} more`} · posted {shortDay(j.posted)}</p>
        </li>); })}</ul>
      <p className="mt-2"><a className={link} href="../#/jobs?visa=stated,sponsor">See all jobs with these visa signs</a></p>
    </>
  );
}

function Countries({ scans, scan }: { scans: ScanEntry[]; scan: ScanEntry }) {
  const { rows, all, moved } = countries(scans, scan);
  return (
    <>
      <p className="mb-2 text-[13px] text-muted">{moved === undefined ? "This scan didn't record what was added and removed." : `${moved} of ${all} countries had jobs added or removed.${moved < all ? " The rest stayed the same." : ""}`} A job open in several countries counts in each.</p>
      <Table label="Every country" rows={rows} id={(r) => r.cc} first={moved === undefined ? "-jobs" : "-added"} limit={10} columns={[
        { key: "name", label: "Country", left: true, value: (r) => r.name, show: (r) => r.name },
        { key: "added", label: "Added", value: (r) => r.added, show: (r) => signed(r.added) },
        { key: "removed", label: "Removed", value: (r) => r.removed, show: (r) => (r.removed === undefined ? "–" : signed(-r.removed)) },
        { key: "jobs", label: "Jobs now", value: (r) => r.jobs, show: (r) => fmt(r.jobs) },
      ]} />
    </>
  );
}

export function Report({ scans, scan, newest, counts, loading, at }: { scans: ScanEntry[]; scan: ScanEntry; newest: boolean; counts?: ScanCounts; loading: boolean; at: string }) {
  const late = newest && overdue(scan.at), head = headline(scan, late), act = newest ? todo(scans, scan, late) : undefined, ok = live(scan);
  const news = ok ? changed(scans, scan, counts) : [], queue = waiting(scans, scan), calm = problems(scans, scan, sourceName).every((p) => p.level === 2);
  const last = scans.filter((s) => s.at < scan.at && live(s)).at(-1);
  return (
    <article aria-label="Daily report" aria-busy={loading} className="grid gap-4">
      <section aria-label="Result" className="rounded-lg border bg-card p-4">
        <h2 className="flex items-center gap-2.5 text-lg font-semibold"><span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded text-sm font-bold", TONE[head.tone][1])}>{TONE[head.tone][0]}</span>{head.text}</h2>
        <p className="mt-1">{late ? "The last one finished" : "Finished"} {when(scan.at)}{scan.start && <>. It took {duration(minutesOf(scan))}</>}.{scan.full && " It was a full scan of every page."}</p>
        {newest && !late && <Next scans={scans} scan={scan} />}
        {act && <div className="mt-3 border-t pt-3"><h3 className="font-semibold">Do you need to do anything? <span className={ANSWER[act.answer]}>{act.answer}.</span></h3><p className="mt-0.5 break-words">{act.text}{act.open && <> <a className={link} href={`${REPO}/actions/workflows/${PAGE[act.open][0]}`}>{PAGE[act.open][1]}</a></>}</p></div>}
      </section>
      <Section at={at} title="The numbers">
        {ok ? <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">{numbers(scans, scan).map((x) => <div key={x.label}><dt className="text-[13px] text-muted">{x.label}</dt><dd className="text-xl font-semibold tabular-nums">{num(x.value)}{x.change !== undefined && <span className="ml-1.5 text-[13px] font-normal text-muted">{signed(x.change)}</span>}</dd></div>)}</dl>
          : <p>Nothing changed on the site.{last && ` It still has the ${num(last.jobsAfter)} jobs from ${shortDay(dayOf(last))}.`}</p>}
      </Section>
      {news.length > 0 && <Section at={at} title="Biggest changes" help="Countries are named here when they moved by at least 20 jobs and by 2% of their size. All of them are in the list below."><Lines list={news} /></Section>}
      {ok && scan.places && <Section at={at} title="Every country"><Countries scans={scans} scan={scan} /></Section>}
      {queue.length > 0 && <Section at={at} title="Still catching up"><Lines list={queue} /></Section>}
      <Section at={at} title="Problems">{calm && !!scan.sources && <p className="mb-2.5">None that need you.</p>}{(!calm || !scan.sources || problems(scans, scan, sourceName).length > 0) && <Attention scans={scans} scan={scan} />}</Section>
      {ok && <Section at={at} title="New jobs worth a look">{counts?.picks ? <Picks list={counts.picks} /> : <p className="text-muted">{loading ? "Loading…" : scan.file && !counts ? "These didn't load." : "This scan is from before new jobs were listed here."}</p>}</Section>}
      <div><a className={link} href={`../dashboard/#/jobs?scan=${encodeURIComponent(scan.id)}`}>Charts and details of this scan</a><ScanLinks scan={scan} /></div>
    </article>
  );
}
