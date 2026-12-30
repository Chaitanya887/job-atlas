/** Job feeds shown with their name and a link, as they ask. Company hiring boards are not listed here. */
export const SOURCE: Record<string, [name: string, url: string]> = {
  arbeitnow: ["Arbeitnow", "https://www.arbeitnow.com"], himalayas: ["Himalayas", "https://himalayas.app"], fourdayweek: ["4dayweek.io", "https://4dayweek.io"], platsbanken: ["Platsbanken", "https://arbetsformedlingen.se/platsbanken"],
  czechlabour: ["Czech labour office", "https://data.mpsv.cz"], jobicy: ["Jobicy", "https://jobicy.com"], weworkremotely: ["We Work Remotely", "https://weworkremotely.com"],
  workingnomads: ["Working Nomads", "https://www.workingnomads.com"], pythonorg: ["Python.org", "https://www.python.org/jobs/"], hackernews: ["Hacker News", "https://news.ycombinator.com/submitted?id=whoishiring"],
  tokyodev: ["TokyoDev", "https://www.tokyodev.com/jobs"],
};
const BOARD: Record<string, string> = { smartrecruiters: "SmartRecruiters", bamboohr: "BambooHR", amazon: "Amazon", remoteok: "Remote OK" };
export const sourceName = (s: string) => SOURCE[s]?.[0] ?? BOARD[s] ?? s[0]!.toUpperCase() + s.slice(1);
