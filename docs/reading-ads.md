# How ads are read

Ads are read by written rules, not AI. The same ad always gives the same answer, and the site can show the sentence that decided it. The rules are in [scraper/classify/](../scraper/classify/).

## Role

[role.ts](../scraper/classify/role.ts) looks at the job title. It covers software, full-stack, frontend, backend, mobile, DevOps and cloud, systems, embedded, data engineering, data science, machine learning, security, testing and engineering management.

Sales, design, product management, and mechanical, electrical or civil engineering are left out. An unusual title can be missed.

**"Technical Lead"** is also a title in road building, pharmacy and other trades. When nothing else in the title says which, the ad decides: it stays if it mentions programming, databases, cloud or similar.

**Paid online tasks**, such as rating AI answers or joining a paid study, aren't jobs. They are recognised by company and title together, because some of these companies also have real jobs. The Jobs page hides them unless "Show paid online tasks" is on, and the dashboard leaves them out of "Who's hiring now".

## Location

[location.ts](../scraper/classify/location.ts) matches countries and cities from [countries.ts](../shared/countries.ts). Places with shared names need care:

- "Dublin, Ohio" is in the US, not Ireland.
- "Georgia" alone is read as the US state. The country needs Tbilisi, Batumi or a country code.
- "Cambridge, NZ" is in New Zealand.
- "London, Ontario" and "Vancouver, BC" are in Canada. "Vancouver, WA" and "Ontario, CA" are in the US.
- "Cape Town, WC" is in South Africa. "Johannesburg, SA" is too, though SA is Saudi Arabia's code.
- "North America" counts as both Canada and the US.
- Hamilton, Newcastle and Victoria don't count without a country or state beside them.

On-site and hybrid jobs outside the covered countries are dropped. Remote jobs open to India are kept, under "Remote, no country".

**Known limit:** a town missing from the list is found only if the ad also names its country.

## Visa

[visa.ts](../scraper/classify/visa.ts) reads the ad sentence by sentence, in English, with some German, French, Japanese, Korean and Chinese wording.

1. A sentence ruling sponsorship out wins: "No sponsorship".
2. Otherwise, an offer of visa help gives "Visa in ad".
3. If the ad says neither, the company is checked against the [sponsor lists](sources.md#visa-evidence) for the job's country.
4. If there is no confirmed match, relocation help gives "Relocation help".
5. A near match gives "Possible sponsor". Otherwise the label is "Unknown".

Questions from application forms ("Do you require sponsorship?") are ignored, as are "Visa" the card company and "no relocation", which says nothing about visas. "We prioritise people who don't need a visa" counts as neither an offer nor a refusal.

Every scan also checks the quotes behind stored "Visa in ad" labels again, so a better rule corrects ads that aren't due to be read again.

**Known limits:** unusual wording can be missed. Two companies with the same name can be confused, so check the source shown on the job.

## Language

[language.ts](../scraper/classify/language.ts) sorts ads into four groups:

| Result | When |
|---|---|
| English | Written in English and asks for nothing else |
| Another language helps | "German is a plus" |
| Another language needed | Asked for in the title or text, or the ad isn't in English |
| Unknown | Not enough text to tell |

"English is enough" hides only the third group.

**Known limit:** some teams work in a local language without saying so.

## Experience

[experience.ts](../scraper/classify/experience.ts) finds the years an ad requires, such as "3+ years", "5–8 years" or "3年以上".

- If an ad has several demands, the largest counts.
- "5 years, or 3 with a master's" counts as 3.
- "Nice to have" years and company history ("20 years in business") are ignored.

If no number is found, the ad shows as not giving one, and the experience filter never hides it.

## Remote

[remote.ts](../scraper/classify/remote.ts) works out who may take a remote job. The location field wins. The text is used when that field names no place.

| Result | Example |
|---|---|
| Open worldwide | "Work from anywhere in the world" |
| Open to Asia | "Remote, APAC" |
| Open to India | "Candidates based in India" |
| Limited | "Remote (US only)", "anywhere in Europe" |
| Not stated | "Remote", with nothing more |

"Work from anywhere for four weeks a year" is a perk, so it doesn't count. Requested working hours or time zones are shown when the ad gives them.

"Remote from India" shows the first three. "Not stated" jobs appear there only when you turn them on.

## Best for you

[score.ts](../web/src/score.ts) adds points for matching role, years, skills, country, visa evidence and a recent ad, and takes points away for asking too much experience, refusing sponsorship or being old. It only changes the order. Nothing is hidden, and your choices stay in your browser.

## Hidden gems

A gem has visa evidence and at most 60 open jobs, doesn't mostly refuse sponsorship, isn't in [well-known.txt](../data/well-known.txt), and doesn't look like a recruitment agency by name. The score rises with visa offers and recent hiring. It says nothing about what the company is like to work for.

## Checking accuracy

The rules are covered by unit tests in [tests/](../tests/). In December 2026, random real ads were also checked by hand during development: location, remote and experience each came out above 90% correct. These were small samples, so expect mistakes.
