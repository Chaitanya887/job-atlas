# How it works

Each daily run has three steps. All of them run on GitHub Actions, defined in [daily.yml](../.github/workflows/daily.yml).

```mermaid
flowchart TD
  D[("data branch")] --> P[prepare.ts]
  L["Board lists, sponsor registers,<br/>company websites"] --> P
  P --> R["run.ts, once per source, in parallel"]
  R --> S["Results per source"]
  S --> M[merge.ts]
  M --> D
  M --> F["Website data files"]
  F --> G[GitHub Pages]
```

## 1. Prepare

[prepare.ts](../scraper/prepare.ts) refreshes the sponsor lists and grows the list of company boards. A "board" is one company's page on a hiring system, for example `jobs.lever.co/acme`. The [company finder](sources.md#company-finder) also runs here.

If a sponsor list fails to download, the previous copy is kept.

## 2. Scan

[run.ts](../scraper/run.ts) reads one hiring system or feed. GitHub starts one job per source, so a slow or broken source doesn't hold up the others. Each source stops after 60 minutes.

Not every board is read every day. The rules are in [due.ts](../scraper/due.ts):

| Board | How often |
|---|---|
| Has matching jobs, or is a feed | Daily |
| Has matching jobs, on Workable | Every third day, or daily after a missed turn. Workable blocks us after a few hundred requests, and this leaves room for boards we have never read |
| Never read successfully | Daily, until it loads or has failed three times in a row |
| No matching jobs | Weekly |
| Failed three times in a row, or ten if it had matching jobs | About monthly |

Boards with matching jobs go first, the longest unread at the front. The rest of the order changes daily, so a service that starts refusing us never hits the same boards each time. A board not reached in time is left for a later run.

For each ad, the scan keeps those with a tech title in a covered place, then works out visa support, languages, years of experience, skills and who may take a remote job. See [How ads are read](reading-ads.md).

Requests identify themselves as `job-atlas/1.0`. When a service says "too many requests", everything sent to that service waits. Services known to refuse bursts have a fixed minimum gap in [http.ts](../scraper/http.ts).

## 3. Merge and publish

[merge.ts](../scraper/merge.ts) combines the new results with the stored jobs:

- **Duplicates are removed.** The same company, title and place count as one job. A company's own ad beats a copy from a feed.
- **Company names are joined.** "BearingPoint Austria" and "BearingPoint Romania" become one company, using names and websites. The rules are in [identity.ts](../scraper/identity.ts).
- **Sponsor evidence is attached,** by matching each company against the lists for the job's own country.
- **New boards are added** when a feed's ad links to a company's hiring page. They are read from the next run on.

It then writes the day's [scan log](maintaining.md#start-with-the-days-log), which also appears on the run's page on GitHub: a verdict, jobs per source, and jobs per country with the change since the last run.

## When something goes wrong

- **A board doesn't load:** its jobs stay for up to 7 days after they were last seen, marked internally as stale.
- **A board loads without a job:** the job is removed straight away.
- **A feed that only shows its newest jobs (TokyoDev, Arbeitnow):** a job pushed off the end stays until 60 days after it was posted, or 30 for Arbeitnow, whose feed covers a week. Arbeitnow's page for a removed ad says so, so each of these ads is checked every third day and removed when it is gone. A job that vanishes while older ones are still listed was taken down, so it is removed.
- **A feed that had 20 or more jobs suddenly has none:** that counts as a failure, so its jobs are kept for up to 7 days.
- **A source crashes or runs out of time:** the boards it had read by then are used, and the log names the source.
- **A site changes its format:** the reader reports a failure. It does not report "no jobs", which would delete good data.
- **The total falls by more than 40%:** nothing is published. See [Maintaining it](maintaining.md#nothing-was-published).

## Storage

There is no database. [store.ts](../scraper/store.ts) is the only file that knows where data lives.

| File on the `data` branch | Contents |
|---|---|
| `jobs/*.json` | Jobs, one file per region |
| `companies.json` | Companies and their visa evidence. Companies with no matching job now are worked out from `boards.json` when publishing |
| `boards.json` | Every known board and when it last loaded |
| `sponsors.json`, `curated.json` | Names from registers, and evidence from smaller lists |
| `finder.json` | Company websites already visited |
| `meta.json` | Totals, last update and results per source |
| `logs/` | One log per day for the last 14 days |

The [scan history](../history/README.md) is different: it is on `main`, is never deleted, and gets one commit per scan. [history.ts](../scraper/history.ts) copies it from the daily logs. `history/details` holds one file per scan with its jobs counted by location, site, role, level, visa label, language and remote reach. Jobs are counted per combination of countries, so any choice of countries adds up exactly. Until a scan is saved there, its counts wait in `scans/` on the `data` branch, also for 14 days.

[merge.ts](../scraper/merge.ts) turns this into `data/scans` for the dashboard: a list of all scans, and one file for each of the last 90. That file also holds up to 10 new jobs for the daily report, chosen by `pickJobs` in [scans.ts](../scraper/scans.ts): a recent ad in English that offers a visa in plain words, or a known sponsor. Each keeps the sentence that says so, which the report shows. An ad whose wording leaves any doubt is left out. It also counts how old the added ads are (`agesOf`), because a page read for the first time brings old ads too. This runs last, and a failure there never stops the jobs from being published.

The `data` branch always holds a single commit, which keeps the repository small but means it has no history. Backups cover that: about once a week the run saves a zip under [Releases](https://github.com/Chaitanya887/job-atlas/releases) and keeps the last eight. Full ad texts are not stored, only the sentences used as evidence.

## The website

There are three pages: the job site, the [dashboard](https://chaitanya887.github.io/job-atlas/dashboard/) in [web/src/dashboard](../web/src/dashboard), and the [daily report](https://chaitanya887.github.io/job-atlas/report/) in [web/src/report](../web/src/report), which reads the same scans as the dashboard. They share styles and small parts but the job site loads none of the scans' data.

[report.ts](../web/src/report/report.ts) writes the report's sentences in the browser from the stored scans, so older scans have a report too, and better wording changes all of them.

The site is static. It loads the job files when opened and does all searching, filtering and ranking in the browser.

US jobs are half of all jobs. They load right after the others, so the page opens without waiting for them. Companies with no matching job now load with the Companies page.

"Posted within" starts at 3 months, so older ads are hidden at first, not deleted, because the company still lists them. The starting limit is `OLD_DAYS` in [lib.ts](../web/src/lib.ts).

Saved, hidden and applied jobs, preferences and the theme are kept in the browser's local storage. Clearing site data removes them.
