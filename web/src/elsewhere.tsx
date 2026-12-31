import { elsewhere } from "../../shared/elsewhere.ts";
import { BY_CODE } from "../../shared/countries.ts";
import { countryName } from "./lib.ts";

const link = "underline hover:text-accent";
export const NZ_CHECK = "https://immigration.govt.nz/work/requirements-for-work-visas/approved-employers/accredited-employer-list";
/** Job sites we may not read, opened with the current search. Shown while exactly one country is chosen. */
export function Elsewhere({ countries, query }: { countries: string[]; query: string }) {
  const c = countries.length === 1 ? countries[0]! : "";
  if (!BY_CODE[c]) return null;
  return (
    <div className="border-b px-4 py-2 text-xs text-muted">
      <p>More jobs in {countryName(c)}, on other sites: {elsewhere(c, countryName(c), query).map(([n, u], i) => <span key={n}>{i > 0 && ", "}<a className={link} href={u} target="_blank" rel="noreferrer">{n}</a></span>)}</p>
      {c === "NZ" && <p className="mt-1">New Zealand employers must be accredited to hire on a work visa. <a className={link} href={NZ_CHECK} target="_blank" rel="noreferrer">Check a company</a></p>}
      {c === "CA" && <p className="mt-1"><a className={link} href="#/overview">How Canadian work permits work</a></p>}
      {c === "ZA" && <p className="mt-1"><a className={link} href="#/overview">How South African work visas work</a></p>}
      {c === "US" && <p className="mt-1"><a className={link} href="#/overview">How US work visas work</a></p>}
    </div>
  );
}
