# Sources

A source is read only if it offers its data openly and its terms, as far as we could find and read them, allow this use. Bot checks and blocks are never worked around. Terms were checked in December 2026 and can change.

## Company hiring pages

These carry the company's own ads and are the main source.

- **Hiring systems:** Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee, Personio, Teamtailor, BambooHR, Breezy, Pinpoint, Rippling, Deel, Workday
- **One company's own site:** Amazon, Atlassian

Workday companies are added by hand in [companies.extra.csv](../data/companies.extra.csv), because their addresses can't be guessed.

The starting list of boards comes from [storesignalhq/ats-job-boards](https://github.com/storesignalhq/ats-job-boards) (CC BY 4.0) and [job-board-aggregator](https://github.com/Riley-Dorrington/job-board-aggregator) (MIT).

## Job feeds

Each feed is named on the site, and its jobs link back to it.

| Feed | Covers | Notes |
|---|---|---|
| [Arbeitnow](https://www.arbeitnow.com) | Mostly Germany and Europe | Its feed lists the last 7 days. Older jobs stay for 30 days after posting, unless their page says the ad was removed |
| [Himalayas](https://himalayas.app) | Remote | Every remote tech job open to India, plus the first pages for selected countries in Asia, the Middle East, Egypt, South Africa, Australia, New Zealand and Canada. Ads open to more than eight countries are shown for India only |
| [4dayweek.io](https://4dayweek.io) | Worldwide | Lists ordinary jobs too. Asks for a link back |
| [Platsbanken](https://arbetsformedlingen.se/platsbanken) | Sweden | Public employment service, CC0. Many ads are in Swedish |
| [Czech labour office](https://data.mpsv.cz) | Czechia | Open data. Employers mark jobs open to work-permit or Blue Card holders. Very few ads are in English |
| [Jobicy](https://jobicy.com) | Remote | Asks for credit and a direct link |
| [We Work Remotely](https://weworkremotely.com) | Remote | Public feeds, credit asked |
| [Working Nomads](https://www.workingnomads.com) | Remote | Small |
| [Python.org](https://www.python.org/jobs/) | Worldwide | Small. Gives no posting date |
| [Hacker News](https://news.ycombinator.com/submitted?id=whoishiring) | Worldwide | Monthly "Who is hiring" posts, read through the Algolia search service |
| [TokyoDev](https://www.tokyodev.com/jobs) | Japan | The site's own feed, with its newest 20 jobs. Each entry says whether people can apply from abroad and how much Japanese is needed. Jobs that leave the feed stay for 60 days after posting |

## Visa evidence

| Source | Country | Counts as |
|---|---|---|
| [Home Office register of licensed sponsors](https://www.gov.uk/government/publications/register-of-licensed-sponsors-workers) | UK | Known sponsor |
| [IND register of recognised sponsors](https://ind.nl/en/public-register-recognised-sponsors) | Netherlands | Known sponsor |
| [Employment permit statistics](https://enterprise.gov.ie/en/publications/employment-permit-statistics-2025.html) | Ireland | Sponsored before |
| [USCIS H-1B employer data](https://www.uscis.gov/tools/reports-and-studies/h-1b-employer-data-hub) | US | Sponsored before. The newest file found covers 2023 |
| [LMIA employers list](https://open.canada.ca/data/en/dataset/90fed587-1364-4f33-a9ee-208181dc0b97) | Canada | Sponsored before. The last eight quarters, only employers approved for tech jobs or through the Global Talent Stream. Open Government Licence – Canada |
| [Japan Dev](https://japan-dev.com) company pages | Japan | Known sponsor, when the page says so |
| [TokyoDev](https://www.tokyodev.com) | Japan | Possible sponsor. 40 companies saved in December 2026 and no longer refreshed, because the page refuses GitHub's servers |
| [Community relocation list](https://github.com/kaf-lamed-beyt/orgs-sponsoring-relocation) (2024) | Several | Possible sponsor |
| [companies.extra.csv](../data/companies.extra.csv) | Any | Known sponsor, added by hand with proof |

An exact name match gives the full label. A near match, or a very common name, only gives "Possible sponsor".

New Zealand has an official [accredited employer checker](https://immigration.govt.nz/work/requirements-for-work-visas/approved-employers/accredited-employer-list) but no download was found, so the site links to it.

Canada's list is read from its public page once a week, with 20 seconds between files, as the site's `robots.txt` asks. Hires that need no LMIA, such as some company transfers, aren't in it. Canada's Job Bank publishes its ads as monthly files, but without employer names or links, so the site links to Job Bank instead.

## Company finder

[finder.ts](../scraper/sources/finder.ts) looks for hiring pages that no list has. It runs daily for up to 300 companies and 8 minutes.

1. It takes companies from [Wikidata](https://www.wikidata.org) (CC0), the [public list of Y Combinator companies](https://github.com/yc-oss/api), and companies seen only in feeds.
2. Countries with the fewest jobs go first. At least a quarter of the visits are kept for US companies, while any are waiting.
3. It reads the company's `robots.txt` and stays away from pages it disallows.
4. It opens the home page and at most two careers links, looking for a hiring system it can read.
5. It doesn't visit the same site again for 90 days, or 7 if the site was down.

Up to 100 more visits a day go to companies whose board has stopped loading, because they may have moved to another hiring system.

A page linking to more than two boards is treated as a directory and ignored.

## Linked, not read

When exactly one country is chosen, the site offers links to other job sites, with the search filled in where possible. The list is in [elsewhere.ts](../shared/elsewhere.ts).

| Site | Why it is only linked |
|---|---|
| LinkedIn, Indeed, Bayt, GulfTalent, Naukrigulf, ITviec, Cake, Wantedly, Green, Glints, Welcome to the Jungle, Relocate.me, Trade Me | No public feed found. Reading them would mean scraping |
| Landing.jobs, Kalibrr, The Hub | Terms forbid copying or scraping |
| Seek, JobsDB, GaijinPot, Akhtaboot, Just Join IT, No Fluff Jobs, Wanted | `robots.txt` blocks the job data |
| German job agency, TopDev | They refused our requests |
| MyCareersFuture | Terms couldn't be read |
| Tecnoempleo | No terms found |
| Berlin Startup Jobs | Its feed has only short excerpts, too little to judge visa or language |
| EURES | No public API or clear permission found |
| Wellfound | Uses bot checks |
| Y Combinator job pages | Terms forbid scraping |

## Not used

- **Adzuna:** its terms forbid collecting listings directly from employers, which is how Job Atlas works.
- **Remotive:** its terms limit republishing.
- **JOIN:** its terms forbid automated access.
- **NAV (Norway), France Travail, VDAB (Belgium), ITJobs (Portugal), Saramin (Korea), Reed (UK):** possible later. Each needs someone to register or get a key.
