# Maintaining Job Atlas

The site needs no routine work. This page is for changing it, or for when something breaks.

## What runs by itself

| Workflow | When | What it does |
|---|---|---|
| [Daily scan](../.github/workflows/daily.yml) | 00:30 UTC daily (6:00 am in India), started by cron-job.org, or by hand | Scans, stores the data and publishes |
| [Publish site](../.github/workflows/site.yml) | A push to `main` that changes `web/`, `shared/`, `data/` or `scraper/`, or by hand | Rebuilds the site from stored data, without scanning |
| [Check the report](../.github/workflows/check.yml) | After every scan and every rebuild, and five times a day | Compares the published report with the stored data and repairs it. Starts the day's scan if it is missing |
| [Tests](../.github/workflows/ci.yml) | Every push to `main` and every pull request | Type check, unit tests and build |

### The daily timer

GitHub's own schedule started runs 6 to 8 hours late, so a job on [cron-job.org](https://cron-job.org) starts the scan instead. If it fails, [Check the report](#a-correct-report-every-day) starts the scan later that day.

It sends `POST https://api.github.com/repos/Chaitanya887/job-atlas/actions/workflows/daily.yml/dispatches` with the body `{"ref":"main"}` and the header `Authorization: Bearer <key>`. The key is a fine-grained GitHub token for this repository only, with **Actions: Read and write**. It is stored only on cron-job.org. An answer of 200 or 204 means the scan started; 401 means the key is wrong, expired or deleted.

### A correct report every day

[Check the report](../.github/workflows/check.yml) needs nobody. It works in two steps:

1. **Is today's scan there?** [watch.ts](../scraper/watch.ts) starts one if the timer didn't, or once more if it failed. Two scans a day is the limit, so job sites aren't read over and over.
2. **Is the page right?** [check-page.ts](../scraper/check-page.ts) opens the published report in a browser. It counts the jobs again from the stored data: in total, by country, by site and by age, and looks up every recommended job. If anything differs, the site is rebuilt and checked again, at most three times a day.

If the page is still wrong after that, the run fails with a list of what differs, and someone has to look. To see a repair work, start the check by hand with **Practise a repair** ticked. To run it on your computer: `STATE_DIR=<stored data> PW_CHANNEL=msedge npx tsx scraper/check-page.ts`.

GitHub starts its own timed runs hours late at times, so a scan started as a backup can come in the afternoon.

## Does my change need a scan?

| Change | Scan needed? |
|---|---|
| Website, wording, filters, links | No. Live a few minutes after pushing |
| Sponsor matching or company names | No. Worked out again from stored data |
| How ads are read, new countries or new sources | Yes. The next daily run starts it |

After changing a rule in `visa.ts`, `language.ts`, `remote.ts` or `experience.ts`, raise `CLASSIFIER` in [visa.ts](../scraper/classify/visa.ts), so stored ads are read again.

## Run a scan by hand

The site shows when the jobs were last updated, at the top of every page. After 32 hours without an update it adds "(scan overdue)". Click it to open the Daily scan page, then choose **Run workflow** and leave both boxes unticked. You must be signed in to GitHub as someone with write access.

On GitHub, open **Actions → Daily scan → Run workflow**. Two options are offered:

- **Read every board, not only those due today:** use it after adding a country or changing how ads are read. Each source still stops after an hour, so large ones may need several days to catch up.
- **Publish even if the job count falls sharply:** see [below](#nothing-was-published).

Only one scan runs at a time. The site keeps working while it runs.

With the GitHub command line tool:

```bash
gh workflow run daily.yml -f full=true
```

## Common changes

### List a company whose jobs can't be read

Add its name, website and careers page to [careers.csv](../data/careers.csv). It then appears under Companies as "Check on their site". Companies from Wikidata are listed this way automatically.

### Add a company

Add a line to [companies.extra.csv](../data/companies.extra.csv):

| Column | Value |
|---|---|
| `ats` | Hiring system, such as `lever`. Leave blank if it isn't supported |
| `slug` | The company's name in its careers address: `spotify` in `jobs.lever.co/spotify`. For Workday it has three parts, such as `nvidia\|wd5\|NVIDIAExternalCareerSite`. In the file, write plain `\|` characters |
| `company_name` | Name to show |
| `website` | Its home page |
| `visa_countries` | Two-letter codes separated by spaces, only if you know it sponsors there |
| `note_url` | Your proof |

The company is added at the next daily scan.

### Add a country

1. Add a line to [countries.ts](../shared/countries.ts) with its code, region, other names and main cities.
2. If it is listed under `OTHER_COUNTRIES` in [location.ts](../scraper/classify/location.ts), remove it there. If its cities are under `OTHER_CITIES`, remove those too.
3. Optionally, add its job sites to [elsewhere.ts](../shared/elsewhere.ts).
4. Add tests for any city names shared with other places, then run a scan that reads every board.

### Add a source

1. Read its terms and `robots.txt` first. If they forbid this use, add it as a link instead.
2. Write a reader in [adapters/index.ts](../scraper/adapters/index.ts) and add it to `ADAPTERS`. Make it throw an error when the response looks wrong. If it lists many companies, add it to `FEEDS` as well, and to `NEWEST_ONLY` if it shows only its latest jobs.
3. Add a feed's credit to [sources.ts](../shared/sources.ts). A test fails if it is missing.
4. Add its name to the `ats` list in [daily.yml](../.github/workflows/daily.yml) and to [scan-all.sh](../scan-all.sh).
5. Add a trimmed real response to the tests, then try it: `npm run scan -- --ats NAME --limit 20`.

### Change "Hidden gems"

Add a company to [well-known.txt](../data/well-known.txt) to keep it out.

## When something breaks

### Start with the daily report

The [daily report](https://chaitanya887.github.io/job-atlas/report/) opens from the newspaper icon on the site, and is ready at about 7:05 am in India. Its first question is whether you need to do anything:

- **No:** nothing was flagged.
- **Not yet:** there is a new problem, or a failed scan is about to be tried again. Most clear by themselves, so look again the next day.
- **Yes:** two scans failed on one day, the scan is overdue, or the same problem was flagged three scans in a row. It says what to do.

The report follows fixed rules in [report.ts](../web/src/report/report.ts), so it can't explain something it has no rule for.

### Then the dashboard

The [dashboard](https://chaitanya887.github.io/job-atlas/dashboard/) opens from the chart icon next to it. **Needs attention** lists what went wrong and for how long. **Scan health** shows every site, why pages failed, and how reliable each site has been. **Jobs** shows what was added and removed, by location, kind and site. It says when a scan is overdue, and a failed scan shows up with its reason.

If it says its data is missing, the jobs aren't affected. Look for "Couldn't write the dashboard's data" in the last run under **Actions**.

### Look back over older scans

The [scan history](../history/README.md) has one line for every scan: jobs added and removed, the total, and the total per continent. Below that, the last 30 scans are shown site by site, with any errors. [scans.csv](../history/scans.csv) has all of it, for Excel or for a program.

Each scan updates it with a commit to `main`, so run `git pull` before you push your own changes. If the update fails, the next scan adds what is missing, as long as the daily logs still exist (14 days).

### Start with the day's log

Open the [logs folder](https://github.com/Chaitanya887/job-atlas/tree/data/logs) on the `data` branch, or use "Scan logs" on the Coverage page. It lists the last 14 days, each marked **OK** or **Needs a look**. Open a day to see:

- what stood out, in plain words, and since which day
- jobs before and after, in total and per country
- each source: boards read, boards that didn't load and why, and boards not reached in time
- whether the sponsor lists were refreshed

If a day has several runs, the newest comes first. Each links to GitHub's full technical log, kept for about 90 days. A failed run is logged too, even if nothing was published. A day with no log means the scan never started or GitHub itself failed, so check the **Actions** page.

The limits for "Needs a look" are at the top of [log.ts](../scraper/log.ts).

### A source fails

The day's log shows how many boards didn't load, and why. A few failures are normal, because companies close or move their boards.

If a whole source fails, run it locally with `npm run scan -- --ats NAME --limit 20`. The last lines show the most common errors. "The answer had a new format" usually means the site changed and the reader needs an update. Jobs stay for up to 7 days, so there is time to fix it.

### Nothing was published

If the total falls by more than 40%, the merge step stops with "refusing to publish". The old site stays up. Look for a source that failed. If the fall is real, run the scan again with **Publish even if the job count falls sharply**.

### The scan worked but the site didn't update

Only one publish runs at a time, and GitHub keeps only one more waiting. If changes are pushed to `main` just as a scan finishes, one of the waiting publishes can be cancelled. Open the run under **Actions** and choose **Re-run failed jobs**, which also covers cancelled ones. Do it within three days, because the scan's results are deleted after that.

### The stored data is damaged

Download a recent `backup.zip` from [Releases](https://github.com/Chaitanya887/job-atlas/releases). It holds a `state` folder with the same files as the `data` branch. Check it locally first: put the folder in the project, then run `npm run merge` and `npm run dev`. If it looks right, replace the contents of the `data` branch with the files in that folder and run **Publish site**.

## Useful commands

| Command | What it does |
|---|---|
| `npm run prepare-data` | Refreshes sponsor lists and boards |
| `npm run scan -- --ats lever --limit 50` | Scans up to 50 boards of one system |
| `npm run scan -- --ats lever --all --minutes 60` | Scans every board of one system, for up to an hour |
| `npm run merge` | Combines results and writes the site's data |
| `npm run dev` | Opens the site locally |
| `npm run build`, `npm run preview` | Builds the site and serves the result |
| `npm run e2e` | Browser tests against the local build |
| `SITE_URL=https://chaitanya887.github.io/job-atlas/ npm run e2e` | Browser tests against the live site |

Scan results collect in `shards/`. Clear that folder before a new local scan if you don't want old results merged again.
