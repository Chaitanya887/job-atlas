/**
 * Job sites we may not read ourselves, offered as "Also search on" links.
 * {q} is the search with %20, {d} the search-with-dashes. Sites whose search address isn't known link to their job page.
 */
type Site = [name: string, url: string];
const indeed = (host: string): Site => ["Indeed", `https://${host}.indeed.com/jobs?q={q}`];
const eures: Site = ["EURES", "https://europa.eu/eures/portal/jv-se/search?keywordsEverywhere={q}"];
const wttj: Site = ["Welcome to the Jungle", "https://www.welcometothejungle.com/en/jobs?query={q}"];
const hub: Site = ["The Hub", "https://thehub.io/jobs?search={q}"];
const bayt = (c: string): Site => ["Bayt", `https://www.bayt.com/en/${c}/jobs/{d}-jobs/`];
const gulf: Site[] = [["GulfTalent", "https://www.gulftalent.com/jobs"], ["Naukrigulf", "https://www.naukrigulf.com/{d}-jobs"]];
const street = (h: string): Site => ["JobStreet", `https://${h}.jobstreet.com/{d}-jobs`];

const SITES: Record<string, Site[]> = {
  GB: [indeed("uk"), ["Reed", "https://www.reed.co.uk/jobs/{d}-jobs"], wttj],
  IE: [indeed("ie"), ["IrishJobs", "https://www.irishjobs.ie/jobs/{d}"], eures],
  DE: [indeed("de"), ["StepStone", "https://www.stepstone.de/jobs/{d}"], ["German job agency", "https://www.arbeitsagentur.de/jobsuche/suche?was={q}"], ["Berlin Startup Jobs", "https://berlinstartupjobs.com/engineering/"], eures],
  NL: [indeed("nl"), eures], FR: [indeed("fr"), wttj, ["France Travail", "https://candidat.francetravail.fr/offres/recherche?motsCles={q}"], eures],
  BE: [indeed("be"), ["VDAB", "https://www.vdab.be/vindeenjob/vacatures?trefwoord={q}"], eures], LU: [indeed("lu"), eures],
  CH: [indeed("ch"), ["jobs.ch", "https://www.jobs.ch/en/vacancies/?term={q}"], eures], AT: [indeed("at"), ["karriere.at", "https://www.karriere.at/jobs/{d}"], eures],
  SE: [indeed("se"), hub, eures], DK: [indeed("dk"), ["Jobindex", "https://www.jobindex.dk/jobsoegning?q={q}"], hub, eures],
  NO: [["NAV", "https://arbeidsplassen.nav.no/stillinger?q={q}"], ["FINN", "https://www.finn.no/job/search?q={q}"], hub, eures], FI: [indeed("fi"), ["Duunitori", "https://duunitori.fi/tyopaikat?haku={q}"], hub, eures], IS: [["Alfreð", "https://alfred.is/"], eures],
  ES: [indeed("es"), ["Tecnoempleo", "https://www.tecnoempleo.com/ofertas-trabajo/?te={q}"], eures], PT: [indeed("pt"), ["ITJobs", "https://www.itjobs.pt/emprego?q={q}"], ["Landing.jobs", "https://landing.jobs/jobs"], eures],
  IT: [indeed("it"), ["InfoJobs", "https://www.infojobs.it/"], eures], GR: [indeed("gr"), ["Kariera", "https://www.kariera.gr/en/jobs"], eures], MT: [["Keepmeposted", "https://keepmeposted.com.mt/"], eures], CY: [["CyprusJobs", "https://www.cyprusjobs.com/en"], eures],
  PL: [["Just Join IT", "https://justjoin.it/job-offers?keyword={q}"], ["No Fluff Jobs", "https://nofluffjobs.com/?criteria={q}"], indeed("pl"), eures], CZ: [indeed("cz"), ["StartupJobs", "https://www.startupjobs.cz/nabidky"], eures], HU: [indeed("hu"), ["Profession", "https://www.profession.hu/"], eures],
  RO: [indeed("ro"), ["eJobs", "https://www.ejobs.ro/"], eures], BG: [["DEV.BG", "https://dev.bg/"], eures], SK: [["Profesia", "https://www.profesia.sk/en/"], eures], SI: [["MojeDelo", "https://www.mojedelo.com/"], eures], HR: [["Posao.hr", "https://www.posao.hr/poslovi/"], eures],
  EE: [["CV.ee", "https://cv.ee/en/search"], eures], LV: [["CV.lv", "https://cv.lv/en/search"], eures], LT: [["CVbankas", "https://www.cvbankas.lt/?keyw={q}"], eures], LI: [eures],
  RS: [["HelloWorld", "https://www.helloworld.rs/oglasi-za-posao/?q={q}"]], UA: [["Djinni", "https://djinni.co/jobs/"]], AM: [["Staff.am", "https://staff.am/en/jobs"]], AL: [["Duapune", "https://duapune.com/"]],
  JP: [["GaijinPot", "https://jobs.gaijinpot.com/en/job?keywords={q}"], ["Japan Dev", "https://japan-dev.com/jobs"], ["TokyoDev", "https://www.tokyodev.com/jobs"], ["Wantedly", "https://www.wantedly.com/projects"], ["Green", "https://www.green-japan.com/"]],
  CN: [["eChinacities", "https://jobs.echinacities.com/"], ["Liepin", "https://www.liepin.com/"]], HK: [["JobsDB", "https://hk.jobsdb.com/{d}-jobs"], indeed("hk")], TW: [["Cake", "https://www.cake.me/jobs/{q}"], ["104", "https://www.104.com.tw/jobs/search/?keyword={q}"], ["Yourator", "https://www.yourator.co/"]], KR: [["Wanted", "https://www.wanted.co.kr/search?query={q}&tab=position"], ["Saramin", "https://www.saramin.co.kr/"]],
  SG: [["MyCareersFuture", "https://www.mycareersfuture.gov.sg/search?search={q}"], street("sg"), indeed("sg")], VN: [["ITviec", "https://itviec.com/it-jobs/{d}"], ["TopDev", "https://topdev.vn/"]], TH: [["JobsDB", "https://th.jobsdb.com/{d}-jobs"], ["JobThai", "https://www.jobthai.com/en"]],
  MY: [street("my"), indeed("malaysia")], ID: [street("id"), ["Glints", "https://glints.com/id/opportunities/jobs/explore?keyword={q}"]], PH: [["Kalibrr", "https://www.kalibrr.com/home/te/{q}"], street("ph"), indeed("ph")],
  AE: [bayt("uae"), ...gulf], SA: [bayt("saudi-arabia"), ...gulf], QA: [bayt("qatar"), ...gulf], BH: [bayt("bahrain"), ...gulf], KW: [bayt("kuwait"), ...gulf], OM: [bayt("oman"), ...gulf],
  JO: [bayt("jordan"), ["Akhtaboot", "https://www.akhtaboot.com/"]], LB: [bayt("lebanon")], EG: [["Wuzzuf", "https://wuzzuf.net/search/jobs/?q={q}"], bayt("egypt")], ZA: [["Pnet", "https://www.pnet.co.za/jobs/{d}"], ["OfferZen", "https://www.offerzen.com/companies"], indeed("za")], IL: [["Drushim", "https://www.drushim.co.il/"]], TR: [["Kariyer.net", "https://www.kariyer.net/is-ilanlari?kw={q}"], indeed("tr")],
  AU: [["Seek", "https://www.seek.com.au/{d}-jobs"], indeed("au")], NZ: [["Seek", "https://nz.seek.com/{d}-jobs"], ["Trade Me Jobs", "https://www.trademe.co.nz/a/jobs"], indeed("nz")],
  CA: [["Job Bank", "https://www.jobbank.gc.ca/jobsearch/jobsearch?searchstring={q}"], indeed("ca"), ["Talent.com", "https://ca.talent.com/jobs?k={q}&l=Canada"]],
  US: [indeed("www"), ["Dice", "https://www.dice.com/jobs?q={q}"], ["Wellfound", "https://wellfound.com/jobs"], ["Y Combinator", "https://www.ycombinator.com/jobs"]],
};

export function elsewhere(country: string, name: string, query: string): Site[] {
  const q = query.trim() || "software engineer";
  const fill = (u: string) => u.replaceAll("{q}", encodeURIComponent(q)).replaceAll("{d}", encodeURIComponent(q.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "software-engineer"));
  const all: Site[] = [["LinkedIn", `https://www.linkedin.com/jobs/search/?keywords={q}&location=${encodeURIComponent(name)}`], ...(SITES[country] ?? []), ["Relocate.me", "https://relocate.me/international-jobs"]];
  return all.map(([n, u]) => [n, fill(u)]);
}
