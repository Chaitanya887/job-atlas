import { useMemo } from "react";
import type { Role } from "../../shared/types.ts";
import { countryName, regionOf, REGIONS, ROLE, type Job } from "./lib.ts";
import { NO_PREFS, type Prefs } from "./score.ts";
import { Button, Facet, Sheet, type Option } from "./ui.tsx";

export const MAX_YEARS = 15;
/** The slider's lowest step means "not set", so nothing is assumed about you. */
export function YearsSlider({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number | null) => void }) {
  const text = value === null ? "Not set" : value === 0 ? "None yet" : `${value}${value === MAX_YEARS ? "+" : ""} ${value === 1 ? "year" : "years"}`;
  return (
    <label className="block py-3">
      <span className="flex justify-between"><span className="font-semibold">{label}</span><span className="text-muted tabular-nums">{text}</span></span>
      <input type="range" min={-1} max={MAX_YEARS} step={1} value={value ?? -1} aria-valuetext={text} onChange={(e) => onChange(Number(e.target.value) < 0 ? null : Number(e.target.value))} className="mt-2 w-full accent-accent" />
    </label>
  );
}

/** Your choices apply as you make them and stay in this browser. */
export function PrefsPanel({ open, onClose, prefs: p, onSave, jobs }: { open: boolean; onClose: () => void; prefs: Prefs; onSave: (p: Prefs) => void; jobs: Job[] }) {
  const options = useMemo(() => {
    const tally = (xs: string[]) => xs.reduce<Record<string, number>>((m, x) => { m[x] = (m[x] ?? 0) + 1; return m; }, {});
    const cc = tally(jobs.flatMap((j) => [...new Set(j.places.map((x) => x.cc))])), tech = tally(jobs.flatMap((j) => j.tech)), role = tally(jobs.map((j) => j.role));
    return {
      countries: Object.keys(cc).map((c): Option => ({ value: c, label: countryName(c), count: cc[c]!, group: regionOf(c) })).sort((a, b) => REGIONS.indexOf(a.group as never) - REGIONS.indexOf(b.group as never) || b.count - a.count),
      skills: Object.keys(tech).map((t): Option => ({ value: t, label: t, count: tech[t]! })).sort((a, b) => b.count - a.count),
      roles: (Object.keys(ROLE) as Role[]).map((r): Option => ({ value: r, label: ROLE[r], count: role[r] ?? 0 })),
    };
  }, [jobs]);
  return (
    <Sheet open={open} onClose={onClose} title="What suits you">
      <div className="px-4 pt-3">
        <p className="text-muted">Pick as much or as little as you like. Jobs that fit move to the top; nothing is hidden. Your choices stay in this browser.</p>
        <div className="border-b"><YearsSlider label="Your experience" value={p.years} onChange={(years) => onSave({ ...p, years })} /></div>
        <Facet title="Roles you want" options={options.roles} selected={p.roles} onChange={(v) => onSave({ ...p, roles: v as Role[] })} />
        <Facet title="Skills you have" options={options.skills} selected={p.skills} onChange={(skills) => onSave({ ...p, skills })} searchable find="Find a skill" />
        <Facet title="Countries you prefer" options={options.countries} selected={p.countries} onChange={(countries) => onSave({ ...p, countries })} searchable />
      </div>
      <div className="sticky bottom-0 flex gap-2 border-t bg-card p-3"><Button variant="solid" className="flex-1" onClick={onClose}>Show jobs</Button><Button onClick={() => onSave(NO_PREFS)}>Reset</Button></div>
    </Sheet>
  );
}
