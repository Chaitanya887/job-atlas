import { ChartColumn, Moon, Newspaper, Sun } from "lucide-react";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { CompaniesPage, CompanyPage } from "./companies.tsx";
import "./index.css";
import { JobsPage } from "./jobs.tsx";
import { cn, keep, NOT_SAVED, overdue, useData, useMarks, useRoute, when } from "./lib.ts";
import { OverviewPage } from "./overview.tsx";
import { Boundary, Notices } from "./problems.tsx";
import { Button, buttonClass, Empty } from "./ui.tsx";

const NAV = [["jobs", "Jobs"], ["companies", "Companies"], ["overview", "Coverage"]] as const;
function Updated({ at, className }: { at: string; className: string }) {
  const late = overdue(at);
  return <a href="https://github.com/Chaitanya887/job-atlas/actions/workflows/daily.yml" title="Opens the daily scan on GitHub" className={cn("text-xs hover:text-accent hover:underline", late ? "font-medium text-maybe" : "text-muted", className)}>Updated {when(at)}{late && " (scan overdue)"}</a>;
}
function App() {
  const { path, params } = useRoute(), marks = useMarks(), data = useData(path === "companies" || path.startsWith("company/"));
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const flip = () => { const d = !dark; setDark(d); document.documentElement.classList.toggle("dark", d); keep("ja.theme", d ? "dark" : "light"); };
  const [unsaved, setUnsaved] = useState(false);
  useEffect(() => { const f = () => setUnsaved(true); addEventListener(NOT_SAVED, f); return () => removeEventListener(NOT_SAVED, f); }, []);
  const page = path.startsWith("company/") ? "companies" : path;
  useEffect(() => { document.title = `${NAV.find(([p]) => p === page)?.[1] ?? "Jobs"} · Job Atlas`; }, [page]);
  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="flex shrink-0 items-center border-b bg-card pr-2 pl-3 sm:gap-2 sm:px-4">
        <a href="#/jobs" aria-label="Job Atlas" className="mr-1 py-3 text-base font-bold tracking-tight whitespace-nowrap sm:mr-4"><span className="max-[400px]:hidden">Job </span>Atlas</a>
        <nav aria-label="Main" className="flex">{NAV.map(([p, l]) => <a key={p} href={`#/${p}`} aria-current={page === p ? "page" : undefined} className={cn("border-b-2 border-transparent px-1.5 py-3 font-medium text-muted hover:text-ink sm:px-3", page === p && "border-accent text-ink")}>{l}</a>)}</nav>
        {data.meta && <Updated at={data.meta.updatedAt} className="ml-auto hidden sm:block" />}
        <a href="./report/" aria-label="Daily report" title="Daily report" className={cn(buttonClass({ variant: "ghost", size: "icon" }), "ml-auto shrink-0 max-[400px]:w-7 sm:ml-1")}><Newspaper /></a>
        <a href="./dashboard/" aria-label="Scan dashboard" title="Scan dashboard" className={cn(buttonClass({ variant: "ghost", size: "icon" }), "shrink-0 max-[400px]:w-7")}><ChartColumn /></a>
        <Button variant="ghost" size="icon" className="shrink-0 max-[400px]:w-7" onClick={flip} aria-label={dark ? "Use light theme" : "Use dark theme"}>{dark ? <Sun /> : <Moon />}</Button>
      </header>
      {data.meta && <Updated at={data.meta.updatedAt} className="shrink-0 border-b bg-card px-4 py-1 sm:hidden" />}
      <Notices data={data} unsaved={unsaved} />
      <div className="min-h-0 flex-1"><Boundary at={`${path}?${params}`}>
        {data.loading ? <Empty title="Loading jobs…" /> : data.error ? <Empty title="Couldn't load the job data"><p>Check your connection, then try again.</p><Button className="mt-3" disabled={data.retrying} onClick={data.retry}>{data.retrying ? "Trying again…" : "Try again"}</Button></Empty>
          : path.startsWith("company/") ? <CompanyPage key={path} data={data} id={path.slice(8)} /> : page === "companies" ? <CompaniesPage data={data} params={params} /> : page === "overview" ? <OverviewPage data={data} /> : <JobsPage data={data} params={params} marks={marks} />}
      </Boundary></div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<StrictMode><Boundary at=""><App /></Boundary></StrictMode>);
