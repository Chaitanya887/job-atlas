import { COUNTRIES } from "../../shared/countries.ts";
import { continentOf, CONTINENTS, countryName, fmt, OLD_DAYS, VISA, VISA_ORDER, when, type Data } from "./lib.ts";
import { sourceName, SOURCE } from "../../shared/sources.ts";
import { Badge } from "./ui.tsx";

const link = "underline hover:text-accent";
export function OverviewPage({ data }: { data: Data }) {
  const m = data.meta!;
  const max = Math.max(1, ...Object.values(m.byCountry).map((c) => c.jobs));
  const codes = [...COUNTRIES.map((c) => c.code), "RM"];
  return (
    <main className="h-full overflow-y-auto"><div className="mx-auto max-w-5xl px-4 py-7">
      <h1 className="text-2xl font-semibold">What's covered</h1>
      <p className="mt-1.5 max-w-[70ch] text-muted">{fmt(m.jobs)} tech jobs at {fmt(m.companies)} companies{m.byCountry.US && `, including ${fmt(m.byCountry.US.jobs)} jobs in the US`}, from {fmt(m.boardsTracked)} company job boards. Last updated {when(m.updatedAt)}.</p>
      <div className="mt-7 grid gap-x-10 md:grid-cols-2">
        {[CONTINENTS.slice(0, 1), [...CONTINENTS.slice(1), undefined]].map((column, i) => <div key={i}>{column.map((r) => {
          const rows = codes.filter((c) => continentOf(c) === r).map((c) => ({ c, ...(m.byCountry[c] ?? { jobs: 0, companies: 0, visa: 0, english: 0 }) })).sort((a, b) => b.jobs - a.jobs);
          return (
            <section key={r ?? "Remote"} className="mb-7"><h2 className="mb-1.5 font-semibold">{r ?? "Remote"}</h2>
              <table className="w-full tabular-nums"><thead><tr className="text-left text-xs text-muted"><th className="pb-1 font-medium">Country</th><th className="pb-1 text-right font-medium">Companies</th><th className="pb-1 text-right font-medium">Visa likely</th><th className="pb-1 text-right font-medium">English OK</th><th className="pb-1 text-right font-medium">Jobs</th></tr></thead>
                <tbody>{rows.map((x) => <tr key={x.c} className="border-t"><td className="py-1.5">{x.jobs ? <a className="hover:text-accent hover:underline" href={`#/jobs?country=${x.c}`}>{countryName(x.c)}</a> : <span className="text-muted">{countryName(x.c)}</span>}<span aria-hidden className="mt-1 block h-1 rounded-full bg-accent" style={{ width: `${Math.max(x.jobs ? 2 : 0, (x.jobs / max) * 100)}%` }} /></td><td className="w-20 text-right">{fmt(x.companies)}</td><td className="w-20 text-right">{fmt(x.visa)}</td><td className="w-20 text-right">{fmt(x.english ?? 0)}</td><td className="w-16 text-right font-semibold">{fmt(x.jobs)}</td></tr>)}</tbody></table></section>
          );
        })}</div>)}
      </div>
      <section className="mt-9"><h2 className="mb-2 text-lg font-semibold">What the visa labels mean</h2><dl className="max-w-[75ch] divide-y border-y">{VISA_ORDER.map((v) => <div key={v} className="grid gap-x-4 py-2 sm:grid-cols-[140px_1fr]"><dt><Badge className={VISA[v].tone}>{VISA[v].label}</Badge></dt><dd>{VISA[v].help}</dd></div>)}</dl></section>
      <section className="mt-9 max-w-[75ch]"><h2 className="mb-2 text-lg font-semibold">Language and old ads</h2><p>A job needs another language when the ad says so or isn't written in English. If the ad is in English and names no other language, it counts as "English OK", though the team may still use the local language day to day. Ads posted over {OLD_DAYS} days ago are hidden until you choose "Any age" under "Posted within", so the numbers above can be higher than the job list shows. They are still open on the company's own page.</p></section>
      <section className="mt-9 max-w-[75ch]"><h2 className="mb-2 text-lg font-semibold">Remote jobs from India</h2><p>"Remote from India" shows remote jobs whose ads say they take people worldwide, in Asia-Pacific or in India. Many ads don't say, so those stay hidden until you turn on "Show jobs that don't say". Office jobs in India are not included.</p></section>
      <section className="mt-9 max-w-[75ch]"><h2 className="mb-2 text-lg font-semibold">US work visas</h2><p>US jobs are left out until you choose United States under Country, because most need an H-1B visa. Places are drawn once a year in a lottery that favours higher pay, and the next sign-up is expected around March 2027. A $100,000 fee on new petitions for people living abroad was extended to September 2027 but is blocked in court for now. This comes from law firm summaries read in December 2026, so check <a className={link} href="https://www.uscis.gov/working-in-the-united-states/h-1b-specialty-occupations">USCIS</a> before you rely on it.</p></section>
      <section className="mt-9 max-w-[75ch]"><h2 className="mb-2 text-lg font-semibold">Daily scans</h2><p>Hiring pages with matching jobs are checked most often and quiet ones weekly. The <a className={link} href="./dashboard/">scan dashboard</a> shows what each scan added and removed, by country and by site, and what didn't load.</p></section>
      <section className="mt-9 max-w-[75ch] pb-8"><h2 className="mb-2 text-lg font-semibold">Limits and credits</h2>
        <p>LinkedIn, Indeed and similar sites don't allow automated reading, so jobs posted only there are missing. Mainland China, Taiwan, Vietnam and Thailand are thinner because many employers use local sites. Choose one country on the Jobs page to get links to its local job sites. Official lists of sponsors are matched for the UK, the Netherlands, Ireland and the US only.</p>
        <p className="mt-3">Board directory: <a className={link} href="https://github.com/storesignalhq/ats-job-boards">storesignalhq/ats-job-boards</a> (<a className={link} href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, filtered and extended) and <a className={link} href="https://github.com/Riley-Dorrington/job-board-aggregator">job-board-aggregator</a> (MIT). Extra jobs: {Object.values(SOURCE).map(([n, u], i, all) => <span key={n}>{i > 0 && (i === all.length - 1 ? " and " : ", ")}<a className={link} href={u}>{n}</a></span>)}. Company lists: <a className={link} href="https://www.wikidata.org">Wikidata</a> (CC0) and <a className={link} href="https://github.com/yc-oss/api">Y Combinator companies</a>. Sponsor data: <a className={link} href="https://www.gov.uk/government/publications/register-of-licensed-sponsors-workers">UK Home Office</a> (Open Government Licence), <a className={link} href="https://ind.nl/en/public-register-recognised-sponsors">Dutch IND</a>, <a className={link} href="https://enterprise.gov.ie/en/publications/employment-permit-statistics-2025.html">Irish permit statistics</a>, <a className={link} href="https://www.uscis.gov/tools/reports-and-studies/h-1b-employer-data-hub">USCIS H-1B data</a>, <a className={link} href="https://japan-dev.com">Japan Dev</a>, <a className={link} href="https://www.tokyodev.com">TokyoDev</a> and a <a className={link} href="https://github.com/kaf-lamed-beyt/orgs-sponsoring-relocation">community relocation list</a>.</p></section>
    </div></main>
  );
}
