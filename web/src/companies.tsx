import type { ColumnDef } from "@tanstack/react-table";
import { ArrowLeft, ExternalLink, Gem, SlidersHorizontal } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import type { Company, Role } from "../../shared/types.ts";
import { ago, cn, countPicks, countryName, countryOptions, dateOf, fmt, isOld, languageNote, list, place, ROLE, setParams, useMedia, useSearchText, withContinents, type Data } from "./lib.ts";
import { NZ_CHECK } from "./elsewhere.tsx";
import { DataTable } from "./table.tsx";
import { Badge, Button, buttonClass, Empty, Facet, Logo, SearchBox, Sheet, Toggle, VisaBadge, type Option } from "./ui.tsx";

type Ev = "ads" | "certain" | "past" | "possible" | "none";
const EV: Record<Ev, { label: string; tone: string }> = { ads: { label: "Offers visas in ads", tone: "bg-yes-soft text-yes" }, certain: { label: "Known sponsor", tone: "bg-accent-soft text-accent" }, past: { label: "Sponsored before", tone: "bg-accent-soft text-accent" }, possible: { label: "Possible sponsor", tone: "bg-maybe-soft text-maybe" }, none: { label: "No evidence yet", tone: "bg-soft text-muted" } };
const evidence = (c: Company): Ev => (c.statedJobs ? "ads" : c.evidence.some((e) => e.certain && !e.past) ? "certain" : c.evidence.some((e) => e.certain) ? "past" : c.evidence.length ? "possible" : "none");
const SIZE: Record<string, [string, number, number]> = { s: ["1–5 open tech jobs", 1, 5], m: ["6–25", 6, 25], l: ["26 or more", 26, Infinity], z: ["None open now", 0, 0], x: ["Check on their site", -1, -1] };
const sizeOf = (c: Company) => c.unread ? "x" : Object.keys(SIZE).find((k) => c.open >= SIZE[k]![1] && c.open <= SIZE[k]![2])!;

export function CompaniesPage({ data, params }: { data: Data; params: URLSearchParams }) {
  const [open, setOpen] = useState(false);
  const desk = useMedia("(min-width: 900px)");
  const current = useRef(params); current.current = params;
  const put = (k: string, v: string | string[] | null) => { const n = new URLSearchParams(current.current); const s = Array.isArray(v) ? v.join(",") : v; s ? n.set(k, s) : n.delete(k); setParams("companies", n); };
  const [q, setQ, search] = useSearchText(params, put), query = search.toLowerCase();
  const gems = params.get("gems") === "1", hiringNow = params.get("hiring") === "1";
  const sel = { country: list(params, "country"), role: list(params, "role"), visa: list(params, "visa"), size: list(params, "size") };
  const key = [query, gems, hiringNow, ...Object.values(sel).map(String)].join("|");

  const { rows, counts } = useMemo(() => {
    const get = { country: (c: Company) => c.countries, role: (c: Company) => c.roles as string[], visa: (c: Company) => [evidence(c)], size: (c: Company) => [sizeOf(c)] };
    const keys = Object.keys(get) as (keyof typeof get)[];
    const counts = { country: {}, role: {}, visa: {}, size: {} } as Record<keyof typeof get, Record<string, number>>;
    const rows: Company[] = [];
    for (const c of data.companies) {
      if ((gems && !c.gem) || (hiringNow && !c.open) || (query && !`${c.name} ${c.about ?? ""} ${c.tech.join(" ")}`.toLowerCase().includes(query))) continue;
      const vals = keys.map((k) => get[k](c));
      const miss = keys.filter((k, i) => sel[k].length && !vals[i]!.some((v) => sel[k].includes(v)));
      if (!miss.length) rows.push(c);
      keys.forEach((k, i) => { if (!miss.length || (miss.length === 1 && miss[0] === k)) for (const v of k === "country" ? withContinents(vals[i]!) : vals[i]!) counts[k][v] = (counts[k][v] ?? 0) + 1; });
    }
    return { rows, counts };
  }, [data.companies, key]);

  const hiring = useMemo(() => countryOptions(data.companies.flatMap((c) => c.countries), counts.country), [data.companies, counts]);
  const columns = useMemo<ColumnDef<Company, any>[]>(() => [
    { id: "name", accessorFn: (c) => c.name.toLowerCase(), header: "Company", cell: ({ row: { original: c } }) => <div className="flex items-center gap-3"><Logo name={c.name} website={c.website} /><div className="min-w-0"><p className="flex items-center gap-1.5"><button type="button" className="truncate text-left font-semibold">{c.name}</button>{c.gem > 0 && <span title="Hidden gem"><Gem className="size-3.5 text-accent" aria-label="Hidden gem" /></span>}</p><p className="truncate text-muted">{c.about ?? (c.tech.slice(0, 5).join(", ") || "\u00a0")}</p></div></div> },
    { id: "countries", accessorFn: (c) => c.countries.length, header: "Hiring in", sortDescFirst: true, cell: ({ row: { original: c } }) => <p className="truncate" title={c.countries.map(countryName).join(", ")}>{!c.countries.length && <span className="text-muted">{c.unread ? "Check on their site" : "None open now"}</span>}{c.countries.slice(0, 2).map(countryName).join(", ")}{c.countries.length > 2 && <span className="text-muted"> +{c.countries.length - 2}</span>}</p> },
    { id: "visa", accessorFn: (c) => Object.keys(EV).indexOf(evidence(c)), header: "Visa evidence", cell: ({ row: { original: c } }) => <Badge className={EV[evidence(c)].tone}>{EV[evidence(c)].label}</Badge> },
    { id: "new", accessorKey: "newWeek", header: "New this week", sortDescFirst: true, meta: { className: "text-right tabular-nums" }, cell: ({ row: { original: c } }) => (c.unread ? "–" : fmt(c.newWeek)) },
    { id: "open", accessorKey: "open", header: "Open jobs", sortDescFirst: true, meta: { className: "text-right tabular-nums font-semibold" }, cell: ({ row: { original: c } }) => (c.unread ? "–" : fmt(c.open)) },
    { id: "gem", accessorKey: "gem", header: "Gem score", sortDescFirst: true, meta: { className: "text-right tabular-nums" }, cell: ({ getValue }) => getValue() || "–" },
  ], []);
  const active = Object.values({ ...sel, country: [] }).flat().length + countPicks(sel.country, hiring.options) + (hiringNow ? 1 : 0);
  const clear = () => { setQ(""); setParams("companies", new URLSearchParams(gems ? { gems: "1", sort: "-gem" } : {})); };
  const filters = (
    <div className="px-4">
      <section className="border-b py-2"><Toggle label="Hiring now" checked={hiringNow} onChange={(v) => put("hiring", v ? "1" : null)} help="Hides companies with no matching tech job here today" /></section>
      <Facet title="Visa evidence" options={(Object.keys(EV) as Ev[]).map((v): Option => ({ value: v, label: EV[v].label, count: counts.visa[v] ?? 0 }))} selected={sel.visa} onChange={(v) => put("visa", v)} />
      <Facet title="Hiring in" searchable options={hiring.options} groups={hiring.groups} selected={sel.country} onChange={(v) => put("country", v)} />
      <Facet title="Roles" options={(Object.keys(ROLE) as Role[]).map((r): Option => ({ value: r, label: ROLE[r], count: counts.role[r] ?? 0 }))} selected={sel.role} onChange={(v) => put("role", v)} />
      <Facet title="Tech openings" options={Object.keys(SIZE).map((s): Option => ({ value: s, label: SIZE[s]![0], count: counts.size[s] ?? 0 }))} selected={sel.size} onChange={(v) => put("size", v)} />
    </div>
  );
  if (data.rest === "loading" || data.rest === "off") return <Empty title="Loading companies…" />;
  return (
    <div className="flex h-full min-h-0">
      {desk && <aside aria-label="Filters" className="w-64 shrink-0 overflow-y-auto border-r bg-card">{filters}</aside>}
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="space-y-2.5 border-b bg-card px-4 py-3">
          <div className="flex gap-2"><SearchBox label="Search companies" value={q} onChange={setQ} />{!desk && <Button onClick={() => setOpen(true)}><SlidersHorizontal />Filters{active > 0 && ` (${active})`}</Button>}</div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <div role="group" aria-label="Lists" className="flex gap-1"><Button size="sm" variant={gems ? "ghost" : "on"} aria-pressed={!gems} onClick={() => { const n = new URLSearchParams(params); n.delete("gems"); n.delete("sort"); setParams("companies", n); }}>All</Button><Button size="sm" variant={gems ? "on" : "ghost"} aria-pressed={gems} onClick={() => { const n = new URLSearchParams(params); n.set("gems", "1"); n.set("sort", "-gem"); setParams("companies", n); }}><Gem />Hidden gems</Button></div>
            <p aria-live="polite" className="ml-auto text-muted tabular-nums">{fmt(rows.length)} companies</p>
            {(active > 0 || q) && <button type="button" onClick={clear} className="font-medium text-accent hover:underline">Clear filters</button>}
          </div>
          {gems && <p className="text-muted">Smaller, less famous companies with visa evidence, ranked by how clearly they sponsor and how actively they are hiring.</p>}
        </div>
        <div className="min-h-0 flex-1">{rows.length ? <DataTable rows={rows} columns={columns} label="Companies" grid="minmax(0,1fr) minmax(0,190px) 144px 96px 80px 88px" rowHeight={desk ? 60 : 86} compact={!desk} sort={params.get("sort") ?? "-open"} onSort={(s) => put("sort", s)} getId={(c) => c.id} onOpen={(c) => { location.hash = `#/company/${encodeURIComponent(c.id)}`; }} resetKey={key}
          mobile={(c) => <div className="flex gap-3 py-2.5"><Logo name={c.name} website={c.website} /><div className="min-w-0"><button type="button" className="block max-w-full truncate text-left font-semibold">{c.name}</button><p className="truncate text-muted">{c.open ? `${fmt(c.open)} open` : c.unread ? "Check on their site" : "None open now"}{c.countries.length > 0 && ` · ${c.countries.slice(0, 2).map(countryName).join(", ")}`}</p><Badge className={`mt-1 ${EV[evidence(c)].tone}`}>{EV[evidence(c)].label}</Badge></div></div>} />
          : <Empty title="No companies match"><Button className="mt-1" onClick={clear}>Clear filters</Button></Empty>}</div>
      </main>
      {!desk && <Sheet open={open} onClose={() => setOpen(false)} title="Filters" side="left">{filters}<div className="sticky bottom-0 border-t bg-card p-3"><Button variant="solid" className="w-full" onClick={() => setOpen(false)}>Show {fmt(rows.length)} companies</Button></div></Sheet>}
    </div>
  );
}

export function CompanyPage({ data, id, showUS }: { data: Data; id: string; showUS: () => void }) {
  const c = data.companies.find((x) => x.id === id);
  const jobs = useMemo(() => data.jobs.filter((j) => j.cid === id).sort((a, b) => dateOf(b).localeCompare(dateOf(a))), [data.jobs, id]);
  if (!c && data.rest === "loading") return <Empty title="Loading company…" />;
  if (!c) return <Empty title="Company not found"><p>It may have no open tech jobs any more.</p><a className={buttonClass({ className: "mt-3" })} href="#/companies">All companies</a></Empty>;
  const usHidden = data.us === "on" ? 0 : c.us ?? 0;
  return (
    <main className="h-full overflow-y-auto"><div className="mx-auto max-w-4xl px-4 py-6">
      <button type="button" onClick={() => (history.length > 1 ? history.back() : (location.hash = "#/companies"))} className="mb-5 inline-flex items-center gap-1.5 text-muted hover:text-accent"><ArrowLeft className="size-4" />Back</button>
      <div className="flex flex-wrap items-start gap-4">
        <Logo name={c.name} website={c.website} className="size-12 text-lg" />
        <div className="min-w-0 flex-1 basis-64"><h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold">{c.name}{c.gem > 0 && <Badge className="gap-1 bg-accent-soft text-accent"><Gem className="size-3" />Hidden gem</Badge>}</h1>{c.about && <p className="mt-1.5 max-w-[65ch]">{c.about}</p>}</div>
        <div className="flex gap-2">{c.website && c.website !== c.careers && <a className={buttonClass()} href={c.website} target="_blank" rel="noreferrer">Website<ExternalLink /></a>}<a className={buttonClass({ variant: "solid" })} href={c.careers} target="_blank" rel="noreferrer">{c.website === c.careers ? "Their website" : "Careers page"}<ExternalLink /></a></div>
      </div>
      <div className="mt-7 grid gap-7 sm:grid-cols-2">
        <section><h2 className="mb-2 font-semibold">Visa evidence</h2>
          <ul className="space-y-1.5">{c.statedJobs > 0 && <li><Badge className={EV.ads.tone}>In ads</Badge> {c.statedJobs} open {c.statedJobs === 1 ? "job offers" : "jobs offer"} visa support</li>}
            {c.evidence.map((e, i) => <li key={i}><Badge className={EV[!e.certain ? "possible" : e.past ? "past" : "certain"].tone}>{!e.certain ? "Possible" : e.past ? "Before" : "Confirmed"}</Badge> {countryName(e.country)}: {e.url ? <a className="underline hover:text-accent" href={e.url} target="_blank" rel="noreferrer">{e.source}</a> : e.source}</li>)}
            {!c.statedJobs && !c.evidence.length && <li className="text-muted">None found yet. Public lists only cover the UK, the Netherlands, Ireland and the US, so ask the company directly.</li>}{c.countries.includes("NZ") && <li><a className="underline hover:text-accent" href={NZ_CHECK} target="_blank" rel="noreferrer">Check whether it is accredited in New Zealand</a></li>}</ul></section>
        <section><h2 className="mb-2 font-semibold">Hiring in</h2><p>{c.countries.map(countryName).join(", ") || <span className="text-muted">{c.unread ? "Not known, because its jobs are on a site we can't read yet." : "No matching tech job open today. Its careers page may list other jobs."}</span>}</p>{c.tech.length > 0 && <><h2 className="mt-4 mb-2 font-semibold">Skills they ask for</h2><div className="flex flex-wrap gap-1.5">{c.tech.map((t) => <Badge key={t} className="bg-soft">{t}</Badge>)}</div></>}</section>
      </div>
      <h2 className="mt-8 mb-2 text-lg font-semibold">{jobs.length ? `${fmt(jobs.length)} open tech ${jobs.length === 1 ? "job" : "jobs"}` : usHidden ? "Open tech jobs" : c.unread ? "Its jobs aren't listed here" : "No matching tech jobs open today"}</h2>
      {c.unread && <p className="mb-3 max-w-[65ch] text-muted">It may well be hiring. Use the button above to look on its own site.</p>}
      {usHidden > 0 && <p className="mb-3 flex flex-wrap items-center gap-3 text-muted">{jobs.length ? "Another " : ""}{fmt(usHidden)} in the US {usHidden === 1 ? "is" : "are"} not shown.<Button size="sm" disabled={data.us === "loading"} onClick={showUS}>{data.us === "loading" ? "Loading US jobs…" : "Show US jobs"}</Button></p>}
      <ul className={cn("divide-y rounded-lg bg-card", jobs.length > 0 && "border")}>{jobs.slice(0, 300).map((j) => <li key={j.id}><a href={`#/jobs?q=${encodeURIComponent(c.name)}&job=${encodeURIComponent(j.id)}${j.places[0]!.cc === "US" ? "&country=US" : ""}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 hover:bg-soft"><span className="min-w-0 flex-1 basis-60"><span className="block font-medium">{j.title}</span><span className="text-muted">{[...place(j).slice(0, 3), languageNote(j), isOld(j) && "Old ad", j.task && "Paid online task"].filter(Boolean).join(" · ")}</span></span><VisaBadge visa={j.visa} /><span className="w-24 text-right text-muted">{ago(dateOf(j))}</span></a></li>)}</ul>
      {jobs.length > 300 && <p className="mt-2 text-muted">Showing the newest 300. <a className="text-accent underline" href={`#/jobs?q=${encodeURIComponent(c.name)}`}>See all in Jobs</a></p>}
    </div></main>
  );
}
