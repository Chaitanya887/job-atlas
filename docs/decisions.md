# Decisions

What was chosen for Job Atlas and why, so later changes don't have to guess. Newest version first.

## Version 2 (December 2026)

Version 2 adds the US, Australia and New Zealand, nine more feeds, the company finder, the experience filter, remote eligibility, "Best for you", one row per company, and continents. As of 24 December 2026 the code is written, but its first full scan has not run, so its effect on job numbers isn't known yet.

**US jobs are off by default.** There are many of them, and most need a visa that is hard to get. They sit in a separate file so that they don't slow the site down for everyone else.

> **US visa background.** H-1B places are drawn in a yearly lottery that favours higher pay, with the next registration expected around March 2027. A $100,000 fee on new petitions for people abroad was extended to September 2027 but is blocked in court for now. This comes from law firm summaries read in December 2026, not from government pages. Check [USCIS](https://www.uscis.gov/working-in-the-united-states/h-1b-specialty-occupations) before relying on it.

**Past approvals have their own label.** The US and Irish lists show who got approvals in earlier years, not who holds a licence today. Calling those companies "Known sponsor" would promise too much.

**The experience filter is off until you set it.** Nothing is assumed about the visitor. Jobs that don't state a number stay visible.

**Unclear remote ads are hidden but counted.** Many remote ads don't say who may apply. Showing them as open to everyone would mislead, and dropping them silently would hide real jobs.

**Australia and New Zealand are on by default.** Both are English-speaking and have employer-sponsored work visas.

**Some large sources were left out.** Adzuna's terms conflict with how Job Atlas works, Wellfound uses bot checks, and Y Combinator's terms forbid scraping its job pages. For Y Combinator, a public list gives the company names and the finder looks at the companies' own websites. The full list is in [Sources](sources.md#linked-not-read).

**Three planned feeds became links.** Landing.jobs forbids this use, the terms of MyCareersFuture couldn't be read, and none were found for Tecnoempleo. Berlin Startup Jobs was tried and dropped, because its feed has only short excerpts.

**Countries are grouped by continent.** The first version used regions such as "Nordics" and "Southern Europe", which made the list long. The Middle East and Turkey are under Asia, and Egypt is under Africa. The old regions remain inside the code, where they only decide which file a job is stored in.

**Website changes no longer wait for a scan.** They are published from stored data within minutes.

## Version 1 (December 2026)

**Hosting is free, on GitHub.** GitHub Actions scans and GitHub Pages hosts, so there is no server to pay for or look after. The cost is some control: scheduled runs can start late, and each job has a time limit.

**There is no database.** The data is small enough for files that a browser can load, and search is instant once they are loaded. If that stops being true, storage is kept in one file, [store.ts](../scraper/store.ts), so it can be replaced.

**All jobs are shown, with a visa label.** Many employers sponsor without saying so in the ad. Showing only confirmed offers would hide most real chances.

**Rules, not AI.** Rules are free, give the same answer every time, and can point to the sentence they used. They do miss unusual wording.

**The scope is Europe, East and Southeast Asia, and the Middle East.** On-site jobs in India, Bangladesh and Sri Lanka were left out from the start.

**Boards are read at different speeds.** Reading every board daily takes too long and mostly finds nothing new, so quiet boards are read weekly.

**Each company is listed once.** Names vary between offices and hiring systems, so they are joined before publishing.

**English comes first.** Jobs that need another language are hidden by default, with their count shown.

## Not planned for now

Daily alerts, an application tracker beyond saved and applied marks, logins, AI resume matching (it needs a paid service), and automatic applying.
