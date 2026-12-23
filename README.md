# Job Atlas

**Open the site: https://chaitanya887.github.io/job-atlas/**

Tech jobs in 65 countries across Europe, East and Southeast Asia and the Middle East, with evidence of visa sponsorship for each job and company. A GitHub Actions workflow rescans everything daily and republishes the site.

## Use it locally

```bash
npm ci
./scan-all.sh        # full scan (Git Bash on Windows); the first run takes the longest
npm run dev          # open the site
```

Scan one source: `npm run scan -- --ats lever --limit 50`, then `npm run merge`.

## Change what it covers

| To change | Edit |
|---|---|
| Countries and cities | `shared/countries.ts` |
| Which job titles count | `scraper/classify/role.ts` |
| How visa wording is read | `scraper/classify/visa.ts` |
| How language needs are read | `scraper/classify/language.ts` |
| Add or correct a company | `data/companies.extra.csv` |
| Who is too famous for "Hidden gems" | `data/well-known.txt` |

`companies.extra.csv` columns: `ats` (hiring system, may be blank), `slug` (the company's name in its careers URL, for example `spotify` in `jobs.lever.co/spotify`), `company_name`, `website`, `visa_countries` (two-letter codes separated by spaces, only when you know the company sponsors there), `note_url` (your proof).

## How it works

1. `scraper/prepare.ts` refreshes the UK and Dutch sponsor registers, Japan Dev, and the list of company boards.
2. `scraper/run.ts` scans one hiring system. Boards with matching jobs are checked daily, quiet ones weekly, dead ones monthly.
3. `scraper/merge.ts` combines results with stored data and writes the site's files.

A job disappears only when its board loads without it. If a board fails, its jobs stay for up to 7 days. If the total falls by more than 40%, nothing is published; rerun the workflow with "Publish even if the job count falls sharply" if the fall is real.

Data lives on the `data` branch as a single commit, with weekly copies under Releases.

## Tests

`npm test`, `npm run typecheck`, and `npm run e2e` (needs `npm run build` and scanned data first).

## Credits

Board directory from [storesignalhq/ats-job-boards](https://github.com/storesignalhq/ats-job-boards) (CC BY 4.0) and [job-board-aggregator](https://github.com/Riley-Dorrington/job-board-aggregator) (MIT). The site's Coverage page lists every source.
