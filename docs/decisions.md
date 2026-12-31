# Decisions

What was chosen for Job Atlas and why, so later changes don't have to guess. Newest version first.

## Version 2 (December 2026)

Version 2 adds the US, Australia and New Zealand, eight more feeds, the company finder, the experience filter, remote eligibility, "Best for you", one row per company, and continents. Its first full scan, on 24 December 2026, took the site from about 19,700 jobs to 69,000, of which about 34,000 are outside the US.

**The US is a country like any other.** Its jobs were off by default at first, because there are many of them and most need a visa that is hard to get. Since 29 December 2026 they are always shown. They are half of the download, so they load right after the rest.

> **US visa background.** H-1B places are drawn in a yearly lottery that favours higher pay, with the next registration expected around March 2027. A $100,000 fee on new petitions for people abroad was extended to September 2027 but is blocked in court for now. This comes from law firm summaries read in December 2026, not from government pages. Check [USCIS](https://www.uscis.gov/working-in-the-united-states/h-1b-specialty-occupations) before relying on it.

**Canada was added on 29 December 2026.** It had been left out only because nobody asked for it, and its places were recognised and dropped. A sample of about 1,900 hiring pages pointed to roughly 5,000 Canadian tech jobs. It has an official list of employers allowed to hire from abroad, and its work permits for tech jobs need no lottery.

**TokyoDev is read through its feed.** Its company page refuses GitHub's servers, so it failed in every scan. The site also publishes a feed for programs, which loads fine, needs no login, and says who may apply from abroad. "Apply from abroad" counts as "Visa in ad", because TokyoDev itself describes such companies as the ones that sponsor visas. "Residency in Japan required" counts as "No sponsorship".

**South Africa was added on 31 December 2026.** English is the usual work language, and software, data and security jobs are on its critical skills list. Its Trusted Employer Scheme would be good visa evidence, but the government statements we could read give only the number of approved companies, not their names. Latin America was left out, because many jobs there need Spanish or Portuguese.

**Past approvals have their own label.** The US, Irish and Canadian lists show who got approvals in earlier years, not who holds a licence today. Calling those companies "Known sponsor" would promise too much.

**The experience filter is off until you set it.** Nothing is assumed about the visitor. Jobs that don't state a number stay visible.

**Unclear remote ads are hidden but counted.** Many remote ads don't say who may apply. Showing them as open to everyone would mislead, and dropping them silently would hide real jobs.

**Australia and New Zealand are on by default.** Both are English-speaking and have employer-sponsored work visas.

**Some large sources were left out.** Adzuna's terms conflict with how Job Atlas works, Wellfound uses bot checks, and Y Combinator's terms forbid scraping its job pages. For Y Combinator, a public list gives the company names and the finder looks at the companies' own websites. The full list is in [Sources](sources.md#linked-not-read).

**Three planned feeds became links.** Landing.jobs forbids this use, the terms of MyCareersFuture couldn't be read, and none were found for Tecnoempleo. Berlin Startup Jobs was tried and dropped, because its feed has only short excerpts.

**Remote OK was tried and removed.** In the first full scan it added 15 jobs, only 3 of them outside the US.

**Countries are grouped by continent.** The first version used regions such as "Nordics" and "Southern Europe", which made the list long. The Middle East and Turkey are under Asia, and Egypt is under Africa. The old regions remain inside the code, where they only decide which file a job is stored in.

**Website changes no longer wait for a scan.** They are published from stored data within minutes.

## Version 1 (December 2026)

**Hosting is free, on GitHub.** GitHub Actions scans and GitHub Pages hosts, so there is no server to pay for or look after. The cost is some control: each job has a time limit, and GitHub's own schedule ran hours late, so an outside timer starts the daily scan.

**There is no database.** The data is small enough for files that a browser can load, and search is instant once they are loaded. If that stops being true, storage is kept in one file, [store.ts](../scraper/store.ts), so it can be replaced.

**All jobs are shown, with a visa label.** Many employers sponsor without saying so in the ad. Showing only confirmed offers would hide most real chances.

**Rules, not AI.** Rules are free, give the same answer every time, and can point to the sentence they used. They do miss unusual wording.

**The scope is Europe, East and Southeast Asia, and the Middle East.** On-site jobs in India, Bangladesh and Sri Lanka were left out from the start.

**Boards are read at different speeds.** Reading every board daily takes too long and mostly finds nothing new, so quiet boards are read weekly.

**Each company is listed once.** Names vary between offices and hiring systems, so they are joined before publishing.

**English comes first.** Jobs that need another language are hidden by default, with their count shown.

## Not planned for now

Daily alerts, an application tracker beyond saved and applied marks, logins, AI resume matching (it needs a paid service), and automatic applying.
