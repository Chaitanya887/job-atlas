#!/usr/bin/env bash
# Full local run: prepare, scan all systems side by side, merge. Extra flags go to the scanner, e.g. ./scan-all.sh --minutes 60
set -u
mkdir -p shards/log
rm -f shards/*.json
npx tsx scraper/prepare.ts || exit 1
for a in greenhouse lever ashby workable smartrecruiters recruitee personio teamtailor bamboohr breezy pinpoint rippling deel workday amazon atlassian arbeitnow himalayas fourdayweek platsbanken czechlabour jobicy weworkremotely workingnomads pythonorg hackernews tokyodev; do
  npx tsx scraper/run.ts --ats "$a" "$@" > "shards/log/$a.txt" 2>&1 &
done
wait
tail -qn 6 shards/log/*.txt
EXPECT_ALL=1 npx tsx scraper/merge.ts
