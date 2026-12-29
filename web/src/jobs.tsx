import type { ColumnDef } from "@tanstack/react-table";
import { Bookmark, Building2, Check, EyeOff, ExternalLink, SlidersHorizontal, Sparkles } from "lucide-react";
import MiniSearch from "minisearch";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Company, Role, Seniority, VisaStatus } from "../../shared/types.ts";
import { ago, cn, countPicks, countryName, countryOptions, dateOf, daysAgo, fmt, fromIndia, isOld, languageNote, lastVisit, LEVEL, list, needsLanguage, OLD_DAYS, place, REMOTE, years, ROLE, setParams, useMedia, usePrefs, useSearchText, VISA, VISA_ORDER, withContinents, yearsIn, type Data, type Job, type MarkApi } from "./lib.ts";
import { Elsewhere } from "./elsewhere.tsx";
import { PrefsPanel, YearsSlider } from "./prefs.tsx";
import { SOURCE } from "../../shared/sources.ts";
import { hasPrefs, score } from "./score.ts";
import { DataTable } from "./table.tsx";
import { Badge, Button, buttonClass, Empty, Facet, Logo, SearchBox, Sheet, Toggle, VisaBadge, type Option } from "./ui.tsx";

const same = (j: Job) => j.cid;
const SORT_ONLY = ["best"];
const isNew = (j: Job) => !!lastVisit && j.firstSeen > lastVisit;
const DATES = [["1", "Last 24 hours"], ["7", "Last 7 days"], ["30", "Last 30 days"]] as const;

/** Builds the search index in slices so the page never freezes. Until it is ready, search falls back to plain matching. */
function useSearch(jobs: Job[]) {
  const [index, set] = useState<MiniSearch<Job>>();
  useEffect(() => {
    if (!jobs.length) return;
    let live = true;
    const m = new MiniSearch<Job>({ fields: ["title", "company", "tech", "place"], extractField: (d, f) => (f === "id" ? d.id : f === "place" ? place(d).join(" ") : f === "tech" ? d.tech.join(" ") : (d as any)[f]), searchOptions: { boost: { title: 3, company: 2 }, prefix: true, fuzzy: (t) => (t.length > 4 ? 0.2 : false), combineWith: "AND" } });
    m.addAllAsync(jobs, { chunkSize: 400 }).then(() => live && set(m)).catch((e) => console.error("Search index failed, using plain matching", e));
    return () => { live = false; };
  }, [jobs]);
  return index;
}

type Key = "country" | "role" | "level" | "visa";
const values: Record<Key, (j: Job) => string[]> = { country: (j) => [...new Set(j.places.map((p) => p.cc))], role: (j) => [j.role], level: (j) => [j.seniority], visa: (j) => [j.visa.s] };

export function JobsPage({ data, params, marks, keepUS }: { data: Data; params: URLSearchParams; marks: MarkApi; keepUS: (on: boolean) => void }) {
  const { jobs, companies } = data;
  const index = useSearch(jobs);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const wide = useMedia("(min-width: 1280px)"), desk = useMedia("(min-width: 900px)");
  const [prefs, savePrefs] = usePrefs();
  const [prefsOpen, setPrefsOpen] = useState(false);
  const mineSet = hasPrefs(prefs);
  const scores = useMemo(() => new Map(mineSet ? jobs.map((j) => [j.id, score(j, prefs)]) : []), [jobs, prefs, mineSet]);
  const sort = params.get("sort") ?? (mineSet ? "best" : "-posted"), best = mineSet && sort === "best";
  const byId = useMemo(() => new Map(companies.map((c) => [c.id, c])), [companies]);
  const current = useRef(params); current.current = params;
  const put = (k: string, v: string | string[] | null) => { const n = new URLSearchParams(current.current); const s = Array.isArray(v) ? v.join(",") : v; s ? n.set(k, s) : n.delete(k); setParams("jobs", n); };
  const [q, setQ, query] = useSearchText(params, put);

  const sel = { country: list(params, "country"), role: list(params, "role"), level: list(params, "level"), visa: list(params, "visa") };
  const days = DATES.find(([v]) => v === params.get("days"))?.[0] ?? null, remote = params.get("remote") === "1", view = params.get("view") ?? "";
  // On unless switched off. Your own lists always show everything you put in them.
  const ownList = view === "saved" || view === "applied" || view === "hidden";
  const english = params.get("lang") !== "any", fresh = params.get("old") !== "1";
  const grouped = params.get("group") !== "off" && !ownList;
  const india = view === "india", unstated = params.get("unstated") === "1", tasks = params.get("tasks") === "1";
  const exp = yearsIn(params.get("exp"));
  const setUS = (on: boolean) => { keepUS(on); const n = new URLSearchParams(current.current), cc = list(n, "country").filter((c) => c !== "US"); on ? n.set("us", "1") : n.delete("us"); if (!on) cc.length ? n.set("country", cc.join(",")) : n.delete("country"); setParams("jobs", n); };
  const filterKey = [exp, unstated, tasks, data.us, query, ...Object.values(sel).map(String), days, remote, view, english, fresh].join("|");

  const { rows, counts, other, old, senior, unsure, paid } = useMemo(() => {
    let base = jobs;
    if (query) {
      if (index) { const hit = new Set(index.search(query).map((r) => r.id)); base = jobs.filter((j) => hit.has(j.id)); }
      else { const words = query.toLowerCase().split(/\s+/); base = jobs.filter((j) => { const t = `${j.title} ${j.company} ${j.tech.join(" ")} ${place(j).join(" ")}`.toLowerCase(); return words.every((w) => t.includes(w)); }); }
    }
    base = base.filter((j) =>
      (view === "hidden" ? marks.hidden.has(j.id) : !marks.hidden.has(j.id)) && (view !== "saved" || marks.saved.has(j.id)) && (view !== "applied" || marks.applied.has(j.id)) && (view !== "new" || isNew(j)) &&
      (!remote || j.remote) && (!india || fromIndia(j) || j.rem?.s === "unstated") && (!days || daysAgo(dateOf(j)) <= Number(days)));
    let other = 0, old = 0, senior = 0, unsure = 0, paid = 0;
    const tooSenior = (j: Job) => exp !== null && !!j.exp && j.exp.min > exp;
    const keys = Object.keys(values) as Key[];
    const sets = Object.fromEntries(keys.map((k) => [k, new Set(sel[k])])) as Record<Key, Set<string>>;
    const counts = Object.fromEntries(keys.map((k) => [k, {} as Record<string, number>])) as Record<Key, Record<string, number>>;
    const rows: Job[] = [];
    for (const j of base) {
      const vals = keys.map((k) => values[k](j));
      const miss = keys.filter((k, i) => sets[k].size && !vals[i]!.some((v) => sets[k].has(v)));
      if (!miss.length) { if (needsLanguage(j)) other++; if (isOld(j)) old++; if (tooSenior(j)) senior++; if (india && !fromIndia(j)) unsure++; if (j.task) paid++; }
      if (!ownList && ((english && needsLanguage(j)) || (fresh && isOld(j)) || tooSenior(j) || (india && !unstated && !fromIndia(j)) || (!tasks && j.task))) continue;
      if (!miss.length) rows.push(j);
      // Each filter's counts ignore that filter itself, so you can see what adding an option would give.
      keys.forEach((k, i) => { if (!miss.length || (miss.length === 1 && miss[0] === k)) for (const v of k === "country" ? withContinents(vals[i]!) : vals[i]!) counts[k][v] = (counts[k][v] ?? 0) + 1; });
    }
    return { rows, counts, other, old, senior, unsure, paid };
  }, [jobs, index, filterKey, marks]);

  const usPending = data.us === "on" ? 0 : data.meta?.byCountry.US?.jobs ?? 0;
  const options = useMemo(() => ({
    // Picking the US here also downloads its jobs, so it is offered before they are loaded.
    country: withUS(countryOptions([...jobs.flatMap(values.country), ...(data.meta?.files["united-states"] ? ["US"] : [])], counts.country), usPending),
    role: (Object.keys(ROLE) as Role[]).map((r): Option => ({ value: r, label: ROLE[r], count: counts.role[r] ?? 0 })),
    level: (Object.keys(LEVEL) as Seniority[]).map((r): Option => ({ value: r, label: LEVEL[r], count: counts.level[r] ?? 0 })),
    visa: VISA_ORDER.map((r): Option => ({ value: r, label: VISA[r].label, help: VISA[r].help, count: counts.visa[r] ?? 0 })),
  }), [jobs, counts, data.meta, usPending]);

  const active = Object.values({ ...sel, country: [] }).flat().length + countPicks(sel.country, options.country.options) + (days ? 1 : 0) + (remote ? 1 : 0) + (exp !== null ? 1 : 0);
  const clear = () => { setQ(""); setParams("jobs", new URLSearchParams(params.get("sort") ? { sort: params.get("sort")! } : {})); };
  const filters = (
    <div className="px-4">
      <section className="border-b py-2">
        {india && <Toggle label="Show jobs that don't say" checked={unstated} onChange={(v) => put("unstated", v ? "1" : null)} help={`${fmt(unsure)} remote jobs don't say who may apply`} />}
        {ownList ? <p className="py-2 text-xs text-muted">Your own lists show every job you put in them, whatever its language, age or experience.</p> : <>
        <Toggle label="English is enough" checked={english} onChange={(v) => put("lang", v ? null : "any")} help={english ? `Hiding ${fmt(other)} that need another language` : `Showing ${fmt(other)} that need another language`} />
        <Toggle label="Hide old ads" checked={fresh} onChange={(v) => put("old", v ? null : "1")} help={`${fresh ? "Hiding" : "Showing"} ${fmt(old)} posted over ${OLD_DAYS} days ago`} />
        <Toggle label="Show paid online tasks" checked={tasks} onChange={(v) => put("tasks", v ? "1" : null)} help={`${tasks ? "Showing" : "Hiding"} ${fmt(paid)}, such as rating AI answers. They pay by the task and aren't jobs.`} />
        <Toggle label="One row per company" checked={params.get("group") !== "off"} onChange={(v) => put("group", v ? null : "off")} help="Shows the top job, with a button for the rest" /></>}
        <Toggle label="Include US jobs" checked={data.us !== "off"} onChange={setUS} help={data.us === "loading" ? "Loading US jobs…" : data.us === "failed" ? "Couldn't load US jobs. Use \"Try again\" above." : `${fmt(data.meta?.files["united-states"] ? data.meta.byCountry.US?.jobs ?? 0 : 0)} jobs before your filters. US work visas depend on a yearly lottery.`} />
      </section>
      {!ownList && <section className="border-b"><YearsSlider label="Your experience" value={exp} onChange={(v) => put("exp", v === null ? null : String(v))} />
        <p className="-mt-1 pb-3 text-xs text-muted">{exp === null ? "Move it to hide jobs that ask for more years than you have." : `Hiding ${fmt(senior)} that ask for more. Jobs that don't say stay visible.`}</p></section>}
      <Facet title="Visa support" options={options.visa} selected={sel.visa} onChange={(v) => put("visa", v)} />
      <Facet title="Country" options={options.country.options} groups={options.country.groups} selected={sel.country} onChange={(v) => put("country", v)} searchable />
      <Facet title="Role" options={options.role} selected={sel.role} onChange={(v) => put("role", v)} />
      <section className="border-b py-3"><p className="mb-2 font-semibold">Posted</p><div className="flex flex-wrap gap-1.5">{DATES.map(([v, l]) => <Button key={v} size="sm" variant={days === v ? "on" : "outline"} aria-pressed={days === v} onClick={() => put("days", days === v ? null : v)}>{l}</Button>)}</div>
        <Button size="sm" className="mt-1.5" variant={remote ? "on" : "outline"} aria-pressed={remote} onClick={() => put("remote", remote ? null : "1")}>Remote only</Button></section>
      <Facet title="Seniority" options={options.level} selected={sel.level} onChange={(v) => put("level", v)} />
    </div>
  );

  const columns = useMemo<ColumnDef<Job, any>[]>(() => [
    { id: "title", accessorFn: (j) => j.title.toLowerCase(), header: "Job", cell: ({ row: { original: j }, table }) => (
      <div className="flex items-center gap-3">
        <Logo name={j.company} website={byId.get(j.cid)?.website} />
        <div className="min-w-0">
          <p className="flex items-center gap-1.5"><button type="button" className={cn("truncate text-left font-semibold", marks.applied.has(j.id) && "text-muted")}>{j.title}</button>{isOld(j) && <Badge className="bg-maybe-soft text-maybe" title={`Posted over ${OLD_DAYS} days ago`}>Old ad</Badge>}{isNew(j) && <Badge className="bg-accent text-accent-ink">New</Badge>}{marks.applied.has(j.id) && <Badge className="bg-soft text-muted">Applied</Badge>}</p>
          <div className="flex items-center gap-2"><p className="truncate text-muted"><a className="hover:text-accent hover:underline" href={`#/company/${encodeURIComponent(j.cid)}`}>{j.company}</a>{languageNote(j) && <> · <span className={cn(needsLanguage(j) && "text-no")}>{languageNote(j)}</span></>} · {ROLE[j.role]}{j.exp && ` · ${years(j)}`}</p>{table.options.meta?.more(j)}</div>
          {best && <Why list={scores.get(j.id)?.why} />}
        </div>
      </div>) },
    { id: "best", accessorFn: (j) => -(scores.get(j.id)?.points ?? 0) * 1e4 + daysAgo(dateOf(j)), header: "Match" },
    { id: "country", accessorFn: (j) => countryName(j.places[0]!.cc) + (j.places[0]!.name ?? ""), header: "Location", cell: ({ row: { original: j } }) => { const p = place(j); return <div className="min-w-0" title={p.join("\n")}><p className="truncate">{p[0]}</p><p className="truncate text-xs text-muted">{[p.length > 1 && `+${p.length - 1} more`, j.remote && (fromIndia(j) ? REMOTE[j.rem!.s].label : "Remote")].filter(Boolean).join(" · ")}</p></div>; } },
    { id: "visa", accessorFn: (j) => VISA_ORDER.indexOf(j.visa.s), header: "Visa", cell: ({ row: { original: j } }) => <VisaBadge visa={j.visa} /> },
    { id: "posted", accessorFn: dateOf, header: "Posted", sortDescFirst: true, cell: ({ row: { original: j } }) => <span className="text-muted" title={dateOf(j)}>{ago(dateOf(j))}</span> },
    { id: "act", header: "", enableSorting: false, cell: ({ row: { original: j } }) => <button type="button" data-stop aria-label={marks.saved.has(j.id) ? `Unsave ${j.title}` : `Save ${j.title}`} aria-pressed={marks.saved.has(j.id)} onClick={() => marks.toggle("saved", j.id)} className={cn("rounded p-1.5 text-muted hover:text-accent", marks.saved.has(j.id) && "text-accent")}><Bookmark className="size-4" fill={marks.saved.has(j.id) ? "currentColor" : "none"} /></button> },
  ], [byId, marks, scores, best]);

  const jobId = params.get("job");
  const job = useMemo(() => (jobId ? jobs.find((j) => j.id === jobId) : undefined), [jobs, jobId]);
  // Only certain once every part has loaded.
  const whole = !data.missing.length && (data.us === "on" || data.us === "off");
  const lostJob = whole && !!jobId && !job;
  const lost = useMemo(() => { if (!whole || !ownList) return 0; const ids = new Set(jobs.map((j) => j.id)); return [...marks[view as "saved"]].filter((id) => !ids.has(id)).length; }, [whole, ownList, view, jobs, marks]);
  const [newCount, indiaCount] = useMemo(() => { const js = jobs.filter((j) => !(english && needsLanguage(j)) && !(fresh && isOld(j)) && (tasks || !j.task) && !marks.hidden.has(j.id)); return [js.filter(isNew).length, js.filter(fromIndia).length]; }, [jobs, english, fresh, tasks, marks]);
  const views = [["", "All"], ...(indiaCount ? [["india", `Remote from India (${fmt(indiaCount)})`]] : []), ...(newCount ? [["new", `New since last visit (${fmt(newCount)})`]] : []), ["saved", `Saved (${marks.saved.size})`], ["applied", `Applied (${marks.applied.size})`], ...(marks.hidden.size ? [["hidden", `Hidden (${marks.hidden.size})`]] : [])] as [string, string][];

  return (
    <div className="flex h-full min-h-0">
      {desk && <aside aria-label="Filters" className="w-64 shrink-0 overflow-y-auto border-r bg-card">{filters}</aside>}
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="space-y-2.5 border-b bg-card px-4 py-3">
          <div className="flex gap-2">
            <SearchBox label="Search title, company, skill or city" value={q} onChange={setQ} />
            {!desk && <Button onClick={() => setFiltersOpen(true)}><SlidersHorizontal />Filters{active > 0 && ` (${active})`}</Button>}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <div className="flex max-w-full gap-1 overflow-x-auto" role="group" aria-label="Lists">{views.map(([v, l]) => <Button key={v} size="sm" variant={view === v ? "on" : "ghost"} aria-pressed={view === v} onClick={() => put("view", v)}>{l}</Button>)}</div>
            <div className="flex gap-1" role="group" aria-label="Order">
              <Button size="sm" variant={best ? "on" : "outline"} aria-pressed={best} onClick={() => (mineSet ? put("sort", "best") : setPrefsOpen(true))}><Sparkles />Best for you</Button>
              {mineSet && <Button size="sm" variant="ghost" onClick={() => setPrefsOpen(true)}>Edit what suits you</Button>}
              {mineSet && <Button size="sm" variant={sort === "-posted" ? "on" : "ghost"} aria-pressed={sort === "-posted"} onClick={() => put("sort", "-posted")}>Newest</Button>}
            </div>
            <p aria-live="polite" className="ml-auto text-muted tabular-nums">{fmt(rows.length)} jobs</p>
            {(active > 0 || q) && <button type="button" onClick={clear} className="font-medium text-accent hover:underline">Clear filters</button>}
          </div>
        </div>
        {(lost > 0 || lostJob) && <p role="status" className="flex flex-wrap items-center gap-x-3 border-b px-4 py-2 text-muted"><span>{lostJob ? "This job is no longer listed. It may have been filled or closed." : `${fmt(lost)} ${lost === 1 ? "job" : "jobs"} you marked ${lost === 1 ? "is" : "are"} no longer listed, probably filled or closed.`}{data.us === "off" && ' US jobs show only when "Include US jobs" is on.'}</span>{lostJob && <button type="button" className="font-medium text-accent hover:underline" onClick={() => put("job", null)}>OK</button>}</p>}
        <Elsewhere countries={sel.country} query={query} />
        <div className="min-h-0 flex-1">
          {rows.length
            ? <DataTable rows={rows} columns={columns} label="Jobs" grid="minmax(0,1fr) minmax(0,190px) 124px 96px 32px" rowHeight={(desk ? 60 : 98) + (best ? 20 : 0)} hidden={SORT_ONLY} groupBy={grouped ? same : undefined} compact={!desk} sort={sort === "best" && !mineSet ? "-posted" : sort} onSort={(s) => put("sort", s)} getId={(j) => j.id} selected={jobId ?? undefined} onOpen={(j) => put("job", j.id)} resetKey={filterKey}
                mobile={(j, more) => <div className="py-2.5"><button type="button" className="block w-full truncate text-left font-semibold">{j.title}</button><div className="flex items-center gap-2"><p className="truncate text-muted">{j.company} · {place(j)[0]}{j.places.length > 1 && ` +${j.places.length - 1}`}</p>{more}</div>{best && <Why list={scores.get(j.id)?.why} />}<p className="mt-1.5 flex items-center gap-2"><VisaBadge visa={j.visa} /><span className="truncate text-xs text-muted">{ago(dateOf(j))}{j.exp && ` · ${years(j)}`}{isOld(j) && " · old ad"}{languageNote(j) && <span className={cn(needsLanguage(j) && "text-no")}> · {languageNote(j)}</span>}</span></p></div>} />
            : <Empty title={view === "saved" ? "No saved jobs yet" : view === "applied" ? "No applications marked yet" : "No jobs match"}>{view && view !== "india" && !active && !q ? "Open a job and use the buttons there to add it to this list." : <Button className="mt-1" onClick={clear}>Clear filters</Button>}</Empty>}
        </div>
      </main>
      <PrefsPanel open={prefsOpen} onClose={() => setPrefsOpen(false)} prefs={prefs} jobs={jobs} onSave={(p) => { savePrefs(p); if (hasPrefs(p)) put("sort", null); }} />
      {job && wide && <aside aria-label="Job details" className="w-[380px] shrink-0 overflow-y-auto border-l bg-card"><Detail job={job} company={byId.get(job.cid)} marks={marks} onClose={() => put("job", null)} /></aside>}
      {!wide && <Sheet open={!!job} onClose={() => put("job", null)} title="Job details">{job && <Detail job={job} company={byId.get(job.cid)} marks={marks} />}</Sheet>}
      {!desk && <Sheet open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Filters" side="left">{filters}<div className="sticky bottom-0 border-t bg-card p-3"><Button variant="solid" className="w-full" onClick={() => setFiltersOpen(false)}>Show {fmt(rows.length)} jobs</Button></div></Sheet>}
    </div>
  );
}

/** Until its jobs are loaded, the US has no count that fits the other filters, so it says so instead. */
function withUS({ options, groups }: ReturnType<typeof countryOptions>, pending: number) {
  if (!pending) return { options, groups };
  return { options: options.map((o): Option => (o.value === "US" ? { ...o, note: "not loaded", help: "Choosing it loads the US jobs" } : o)), groups: groups.map(([g, n]): [string, number | string] => [g, g === "North America" ? `${fmt(n)}+` : n]) };
}

const Why = ({ list }: { list?: string[] }) => <p className="truncate text-xs text-accent">{list?.slice(0, 5).join(" · ") || "No match on what you chose"}</p>;

function Detail({ job: j, company, marks, onClose }: { job: Job; company?: Company; marks: MarkApi; onClose?: () => void }) {
  const mark = (k: "saved" | "applied" | "hidden") => marks[k].has(j.id);
  return (
    <div className="space-y-5 p-5">
      <div>
        <div className="mb-3 flex items-center gap-2.5"><Logo name={j.company} website={company?.website} /><a className="font-medium hover:text-accent hover:underline" href={`#/company/${encodeURIComponent(j.cid)}`}>{j.company}</a>{onClose && <Button variant="ghost" size="sm" className="ml-auto" onClick={onClose}>Close</Button>}</div>
        <h2 className="text-xl leading-snug font-semibold text-balance">{j.title}</h2>
        <p className="mt-1.5 text-muted">{ROLE[j.role]} · {LEVEL[j.seniority]} · posted {ago(dateOf(j)).toLowerCase()}{j.remote && " · remote"}</p>
        {isOld(j) && <p className="mt-2 text-maybe">Posted over {OLD_DAYS} days ago. Some companies leave ads up permanently, so check that it's still open before spending time on it.</p>}
        {j.task && <p className="mt-2 text-maybe">This looks like a paid online task, such as rating AI answers, rather than a job. Tasks like this don't lead to a work visa.</p>}
        {j.stale && <p className="mt-2 text-maybe">This company's job board didn't load on the last check, so the job may have closed.</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <a className={buttonClass({ variant: "solid" })} href={j.url} target="_blank" rel="noreferrer">{SOURCE[j.src] ? `View on ${SOURCE[j.src]![0]}` : "View and apply"}<ExternalLink /></a>
        <Button variant={mark("saved") ? "on" : "outline"} aria-pressed={mark("saved")} onClick={() => marks.toggle("saved", j.id)}><Bookmark />{mark("saved") ? "Saved" : "Save"}</Button>
        <Button variant={mark("applied") ? "on" : "outline"} aria-pressed={mark("applied")} onClick={() => marks.toggle("applied", j.id)}><Check />{mark("applied") ? "Applied" : "Mark applied"}</Button>
        <Button variant="ghost" onClick={() => marks.toggle("hidden", j.id)}><EyeOff />{mark("hidden") ? "Unhide" : "Hide"}</Button>
      </div>
      <section className={cn("rounded-lg p-3.5", VISA[j.visa.s].tone)}>
        <h3 className="font-semibold">{VISA[j.visa.s].label}</h3>
        <p className="mt-0.5 text-ink">{VISA[j.visa.s].help}</p>
        {j.visa.e && (["stated", "relocation", "none"].includes(j.visa.s) ? <blockquote className="mt-2 text-ink">“{j.visa.e}”</blockquote> : <p className="mt-2 text-ink">Source: {j.visa.e}</p>)}
        {!j.read && <p className="mt-2 text-ink">The full ad hasn't been read yet, so check it for visa details.</p>}
      </section>
      <section><h3 className="mb-1 font-semibold">Language</h3><p className={cn(needsLanguage(j) && "text-no")}>{languageNote(j) || (j.lang?.s === "english" ? "English. The ad doesn't ask for another language." : "Not checked yet. Look for language needs in the ad.")}</p>{j.lang?.e && <p className="mt-1 text-muted">{j.lang.e.startsWith("The ad is") ? j.lang.e : `“${j.lang.e}”`}</p>}</section>
      {j.rem && <section><h3 className="mb-1 font-semibold">Who can work remotely</h3><p>{j.rem.s === "limited" ? `Only from ${j.rem.w}.` : `${REMOTE[j.rem.s].label}. ${REMOTE[j.rem.s].help}`}</p>{j.rem.e && <p className="mt-1 text-muted">“{j.rem.e}”</p>}{j.rem.tz && j.rem.tz !== j.rem.e && <p className="mt-1">Hours: “{j.rem.tz}”</p>}</section>}
      <section><h3 className="mb-1 font-semibold">Experience</h3><p>{j.exp ? `Asks for ${years(j)}.` : "The ad doesn't give a number of years."}</p>{j.exp?.e && <p className="mt-1 text-muted">“{j.exp.e}”</p>}</section>
      <section><h3 className="mb-1 font-semibold">{j.places.length > 1 ? "Locations" : "Location"}</h3><ul>{place(j).map((p) => <li key={p}>{p}</li>)}</ul></section>
      {j.tech.length > 0 && <section><h3 className="mb-1.5 font-semibold">Skills mentioned</h3><div className="flex flex-wrap gap-1.5">{j.tech.map((t) => <Badge key={t} className="bg-soft">{t}</Badge>)}</div></section>}
      {company && <section className="border-t pt-4"><h3 className="mb-1 font-semibold">About {j.company}</h3>{company.about && <p className="mb-2">{company.about}</p>}<a className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline" href={`#/company/${encodeURIComponent(company.id)}`}><Building2 className="size-4" />See {company.open === 1 ? "company" : `all ${fmt(company.open)} jobs`}</a></section>}
    </div>
  );
}
export type { VisaStatus };
