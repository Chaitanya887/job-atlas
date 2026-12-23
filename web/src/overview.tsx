import { COUNTRIES } from "../../shared/countries.ts";
import { countryName, fmt, regionOf, REGIONS, VISA, VISA_ORDER, type Data } from "./lib.ts";
import { Badge } from "./ui.tsx";

const link = "underline hover:text-accent";
export function OverviewPage({ data }: { data: Data }) {
  const m = data.meta!;
  const max = Math.max(1, ...Object.values(m.byCountry).map((c) => c.jobs));
  const codes = [...COUNTRIES.map((c) => c.code), "RM"];
  return (
    <main className="h-full overflow-y-auto"><div className="mx-auto max-w-5xl px-4 py-7">
      <h1 className="text-2xl font-semibold">What's covered</h1>
      <p className="mt-1.5 max-w-[70ch] text-muted">{fmt(m.jobs)} tech jobs at {fmt(m.companies)} companies, from {fmt(m.boardsTracked)} company job boards. Last updated {new Date(m.updatedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}.</p>
      <div className="mt-7 grid gap-x-10 gap-y-7 md:grid-cols-2">
        {REGIONS.map((r) => {
          const rows = codes.filter((c) => regionOf(c) === r).map((c) => ({ c, ...(m.byCountry[c] ?? { jobs: 0, companies: 0, visa: 0, english: 0 }) })).sort((a, b) => b.jobs - a.jobs);
          return (
            <section key={r}><h2 className="mb-1.5 font-semibold">{r}</h2>
              <table className="w-full tabular-nums"><thead><tr className="text-left text-xs text-muted"><th className="pb-1 font-medium">Country</th><th className="pb-1 text-right font-medium">Companies</th><th className="pb-1 text-right font-medium">Visa likely</th><th className="pb-1 text-right font-medium">English OK</th><th className="pb-1 text-right font-medium">Jobs</th></tr></thead>
                <tbody>{rows.map((x) => <tr key={x.c} className="border-t"><td className="py-1.5">{x.jobs ? <a className="hover:text-accent hover:underline" href={`#/jobs?country=${x.c}`}>{countryName(x.c)}</a> : <span className="text-muted">{countryName(x.c)}</span>}<span aria-hidden className="mt-1 block h-1 rounded-full bg-accent" style={{ width: `${Math.max(x.jobs ? 2 : 0, (x.jobs / max) * 100)}%` }} /></td><td className="w-20 text-right">{fmt(x.companies)}</td><td className="w-20 text-right">{fmt(x.visa)}</td><td className="w-20 text-right">{fmt(x.english ?? 0)}</td><td className="w-16 text-right font-semibold">{fmt(x.jobs)}</td></tr>)}</tbody></table></section>
          );
        })}
      </div>
      <section className="mt-9"><h2 className="mb-2 text-lg font-semibold">What the visa labels mean</h2><dl className="max-w-[75ch] divide-y border-y">{VISA_ORDER.map((v) => <div key={v} className="grid gap-x-4 py-2 sm:grid-cols-[140px_1fr]"><dt><Badge className={VISA[v].tone}>{VISA[v].label}</Badge></dt><dd>{VISA[v].help}</dd></div>)}</dl></section>
      <section className="mt-9 max-w-[75ch]"><h2 className="mb-2 text-lg font-semibold">Language and old ads</h2><p>A job needs another language when the ad says so or isn't written in English. If the ad is in English and names no other language, it counts as "English OK", though the team may still use the local language day to day. Ads posted over 90 days ago are marked "Old ad".</p></section>
      <section className="mt-9"><h2 className="mb-2 text-lg font-semibold">Last scan by source</h2>
        <div className="overflow-x-auto"><table className="w-full max-w-2xl tabular-nums"><thead><tr className="text-left text-xs text-muted"><th className="pb-1 font-medium">Source</th><th className="pb-1 text-right font-medium">Boards checked</th><th className="pb-1 text-right font-medium">Didn't load</th><th className="pb-1 text-right font-medium">Matching jobs</th></tr></thead><tbody>{m.sources.map((s) => <tr key={s.source} className="border-t"><td className="py-1.5 capitalize">{s.source}</td><td className="text-right">{fmt(s.boards)}</td><td className="text-right">{fmt(s.failed)}</td><td className="text-right">{fmt(s.jobs)}</td></tr>)}</tbody></table></div>
        <p className="mt-2 max-w-[70ch] text-muted">Boards with matching jobs are checked daily and quiet ones weekly. Boards that don't load are mostly companies that closed or moved them.</p></section>
      <section className="mt-9 max-w-[75ch] pb-8"><h2 className="mb-2 text-lg font-semibold">Limits and credits</h2>
        <p>LinkedIn, Indeed and similar sites don't allow automated reading, so jobs posted only there are missing. Mainland China, Taiwan, Vietnam and Thailand are thinner because many employers use local sites. Official sponsor registers are matched for the UK and the Netherlands only.</p>
        <p className="mt-3">Board directory: <a className={link} href="https://github.com/storesignalhq/ats-job-boards">storesignalhq/ats-job-boards</a> (<a className={link} href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, filtered and extended) and <a className={link} href="https://github.com/Riley-Dorrington/job-board-aggregator">job-board-aggregator</a> (MIT). Extra jobs: <a className={link} href="https://www.arbeitnow.com">Arbeitnow</a> and <a className={link} href="https://himalayas.app">Himalayas</a>. Sponsor data: <a className={link} href="https://www.gov.uk/government/publications/register-of-licensed-sponsors-workers">UK Home Office</a> (Open Government Licence), <a className={link} href="https://ind.nl/en/public-register-recognised-sponsors">Dutch IND</a>, <a className={link} href="https://japan-dev.com">Japan Dev</a>, <a className={link} href="https://www.tokyodev.com">TokyoDev</a> and a <a className={link} href="https://github.com/kaf-lamed-beyt/orgs-sponsoring-relocation">community relocation list</a>.</p></section>
    </div></main>
  );
}
