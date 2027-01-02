# Job Atlas

Job Atlas lists tech jobs in 68 countries and shows what is known about visa sponsorship for each job and company. It is for software, data, infrastructure, security, testing and engineering management people who want to work in another country.

**Open the site: https://chaitanya887.github.io/job-atlas/**

It is free, needs no account, and updates daily. Every job links back to the original ad, where you apply.

## What you can do

- **Filter** by continent and country, role, seniority, visa evidence, date and remote work. Filters are kept in the address, so a search can be bookmarked or shared.
- **Hide jobs that need another language.** This is on by default. The number hidden is always shown.
- **Set your years of experience** to hide jobs that ask for more. It is off until you move the slider, and ads that give no number stay visible.
- **Sort by "Best for you"** after choosing roles, countries, skills or years. Each job shows why it ranks where it does.
- **Find remote jobs open to people in India,** meaning ads open worldwide, to Asia-Pacific, or to India by name.
- **See one row per company,** with a button to show its other jobs.
- **Browse companies,** including "Hidden gems": smaller companies with visa evidence that are hiring now.
- **Save, hide or mark jobs as applied.** These choices stay in your browser.
- **Search further.** Pick one country to get links to local job sites that Job Atlas can't include.

## Countries

| Continent | Covered |
|---|---|
| Europe | 43 countries: the EU, the UK, Switzerland, Norway, Iceland, Ukraine, the Balkans, Georgia, Armenia and others |
| Asia | Japan, China, Hong Kong, Taiwan, South Korea, Singapore, Vietnam, Thailand, Malaysia, Indonesia, Philippines, United Arab Emirates, Saudi Arabia, Qatar, Bahrain, Kuwait, Oman, Israel, Jordan, Lebanon, Turkey |
| Africa | Egypt, South Africa |
| Australia & New Zealand | Both |
| North America | United States, Canada |
| Remote, no country | Remote jobs that name no single country |

The full list is in [shared/countries.ts](shared/countries.ts).

## What the visa labels mean

| Label | Meaning |
|---|---|
| Visa in ad | The ad itself offers visa support. |
| Known sponsor | The company is a confirmed sponsor in the job's country. This job may still not be sponsored. |
| Sponsored before | Government records show approvals in an earlier year (Ireland, Canada, US). It may not sponsor now. |
| Relocation help | The ad offers relocation help but doesn't mention a visa. |
| Possible sponsor | A similar name is on a register, or the source is less certain. Check it. |
| Unknown | No evidence either way. |
| No sponsorship | The ad says the company won't sponsor. |

Labels are read by fixed rules, not by a person, and they can be wrong. Open a job to see the sentence or source behind its label, and confirm with the employer. [How ads are read](docs/reading-ads.md)

## Where jobs come from

- **Companies' own hiring pages,** on 14 hiring systems such as Greenhouse, Lever, Ashby, Workable and Workday, plus the job sites of Amazon and Atlassian. This is the main source.
- **Eleven public job feeds,** including 4dayweek.io, Arbeitnow, Himalayas, the Swedish and Czech public employment services, and Hacker News hiring threads.
- **A company finder** that visits company websites to discover more hiring pages.

Sites that forbid or block automated reading, such as LinkedIn and Indeed, are linked to and never read. [All sources, and why some are left out](docs/sources.md)

## How it works

```mermaid
flowchart LR
  P["Prepare<br/>refresh sponsor lists,<br/>find new boards"] --> S["Scan<br/>one job per source,<br/>side by side"]
  S --> M["Merge<br/>remove duplicates,<br/>add visa evidence"]
  M --> W["Publish<br/>GitHub Pages"]
  M --> D[("data branch")]
  D --> P
```

GitHub Actions runs this once a day. There is no server and no database: the results are JSON files, and the website searches them in your browser. [More detail](docs/how-it-works.md)

## Run it locally

You need Node 22 or newer. On Windows, use Git Bash.

```bash
git clone https://github.com/Chaitanya887/job-atlas.git
cd job-atlas
npm ci
```

**With the live data (quickest).** This copies the latest stored results, so nothing is scanned:

```bash
mkdir -p state
git fetch --depth 1 origin data
git archive FETCH_HEAD | tar -x -C state
npm run merge
npm run dev
```

**With your own scan.** Try one source first:

```bash
npm run prepare-data
npm run scan -- --ats lever --limit 50
npm run merge
npm run dev
```

`./scan-all.sh` scans every source and can take hours. Add `--minutes 60` to cap each source at an hour.

## Project layout

| Path | What is in it |
|---|---|
| `scraper/` | The scan: `prepare.ts`, `run.ts`, `merge.ts` and what they use |
| `scraper/adapters/` | One reader per hiring system or feed |
| `scraper/classify/` | Rules that read role, place, visa, language, experience and remote terms |
| `scraper/sources/` | Sponsor lists, board lists and the company finder |
| `shared/` | Countries, types, credits and links to other job sites |
| `web/` | The website (React, Vite, Tailwind) |
| `data/` | Lists edited by hand: extra companies, well-known names |
| `tests/` | Unit tests, and browser tests in `tests/e2e/` |
| `.github/workflows/` | Daily scan, website publishing and tests |

## Tests

```bash
npm run typecheck
npm test
npm run build && npm run e2e
```

The browser tests need job data first (see above) and a browser: run `npx playwright install chromium`, or set `PW_CHANNEL=msedge` to use an installed Edge.

## Limits

- Jobs posted only on sites that can't be read are missing. Mainland China, Taiwan, Vietnam and Thailand are thinner for this reason.
- Official sponsor lists are matched for the UK, the Netherlands, Ireland, Canada and the US only. Elsewhere, evidence comes mostly from the ads.
- H-1B and Irish permit data show past approvals, not a promise.
- "English is enough" means the ad asks for no other language. The team may still use one.
- Company logos load from DuckDuckGo's icon service, so your browser contacts it. Your saved jobs and preferences are not sent anywhere.

## Documentation

- [How it works](docs/how-it-works.md): the pipeline, storage and safeguards
- [Sources](docs/sources.md): what is read, what is only linked, and why
- [How ads are read](docs/reading-ads.md): the rules and where they fail
- [Maintaining it](docs/maintaining.md): scans, changes and fixing problems
- [Decisions](docs/decisions.md): what was chosen, and why
- [Daily report](https://chaitanya887.github.io/job-atlas/report/): how the latest scan went in plain words, what changed, and the day's best new jobs
- [Dashboard](https://chaitanya887.github.io/job-atlas/dashboard/): how the daily scans went, with trends by country and by site
- [Scan history](history/README.md): jobs added and removed by every scan, per site, with errors and totals per continent

## Credits

Board lists come from [storesignalhq/ats-job-boards](https://github.com/storesignalhq/ats-job-boards) (CC BY 4.0, filtered and extended) and [job-board-aggregator](https://github.com/Riley-Dorrington/job-board-aggregator) (MIT). Feeds, sponsor registers and company lists are credited in [Sources](docs/sources.md) and on the site's Coverage page.
