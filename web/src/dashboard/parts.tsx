import { ArrowDown, ArrowUp } from "lucide-react";
import { Component, useState, type ReactNode } from "react";
import type { ScanCounts, ScanEntry, ScanIndex } from "../../../shared/scans.ts";
import { sourceName } from "../../../shared/sources.ts";
import { cn, fmt } from "../lib.ts";
import { shortDay } from "./charts.tsx";
import { dayOf, problems, STATE, type State } from "./model.ts";

export const REPO = "https://github.com/Chaitanya887/job-atlas";

export const link = "underline hover:text-accent";
export interface View { scans: ScanEntry[]; scan: ScanEntry; range: number; /** newest first */ picked: Set<string> }
export type { ScanCounts, ScanIndex };

/** One section failing leaves the others on the page. */
export class Safe extends Component<{ children: ReactNode; at: string }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  componentDidUpdate(old: { at: string }) { if (this.state.broken && old.at !== this.props.at) this.setState({ broken: false }); }
  render() { return this.state.broken ? <p className="text-muted">This part couldn't be shown for this scan. The rest of the page still works.</p> : this.props.children; }
}
export function Section({ title, help, children, className, at }: { title: string; help?: ReactNode; children: ReactNode; className?: string; /** the view, so another scan gets a fresh try */ at: string }) {
  return <section aria-label={title} className={cn("min-w-0 rounded-lg border bg-card p-4", className)}><h2 className="font-semibold">{title}</h2>{help && <p className="mt-0.5 max-w-[75ch] text-[13px] text-muted">{help}</p>}<div className="mt-3"><Safe at={at}>{children}</Safe></div></section>;
}

export const StateMark = ({ state, words = true }: { state: State; words?: boolean }) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><span aria-hidden className={cn("grid size-[18px] shrink-0 place-items-center rounded text-xs font-bold", STATE[state].tone)}>{STATE[state].sign}</span><span className={words ? "" : "sr-only"}>{STATE[state].label}</span></span>;

export function ScanLinks({ scan }: { scan: ScanEntry }) {
  const logged = Date.now() - +new Date(scan.at) < 13 * 864e5;
  return (
    <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
      {logged && <a className={link} href={`${REPO}/blob/data/logs/${dayOf(scan)}.md`}>Day's log</a>}
      {scan.url && <a className={link} href={scan.url}>Full log on GitHub</a>}
      <a className={link} href={`${REPO}/blob/main/history/README.md`}>History of all scans</a>
    </p>
  );
}
export function Attention({ scans, scan }: { scans: ScanEntry[]; scan: ScanEntry }) {
  const list = problems(scans, scan, sourceName), sign = ["✕", "!", "i"], tone = ["bg-no-soft text-no", "bg-maybe-soft text-maybe", "bg-info-soft text-info"], word = ["Important", "Worth a look", "For information"];
  if (!list.length) return <p>{scan.sources ? "Nothing. Every site worked." : "Details weren't kept for this scan."}</p>;
  return <ul className="grid gap-2.5">{list.map((p) => <li key={p.text} className="flex gap-2.5"><span className={cn("mt-px grid size-[18px] shrink-0 place-items-center rounded text-xs font-bold", tone[p.level])}><span aria-hidden>{sign[p.level]}</span><span className="sr-only">{word[p.level]}: </span></span><div className="min-w-0"><p className={cn("break-words", p.level === 0 && "font-medium")}>{p.text}</p><p className="text-[13px] text-muted">{p.n > 1 ? `${p.n} scans in a row, since ${shortDay(p.since!)}. ` : "New in this scan. "}{p.help}</p></div></li>)}</ul>;
}

export function Tile({ label, value, change, good, note, children }: { label: string; value: string; change?: string; /** whether this change is welcome, unwelcome or neither */ good?: boolean; note?: string; children?: ReactNode }) {
  return <div className="min-w-0 rounded-lg border bg-card p-3.5"><p className="text-[13px] text-muted">{label}</p><p className="mt-0.5 text-2xl font-semibold">{value}</p>{change && <p className={cn("text-[13px]", good === undefined ? "text-muted" : good ? "text-yes" : "text-no")}>{change}</p>}{note && <p className="text-xs text-muted">{note}</p>}{children}</div>;
}

export interface Column<T> { key: string; label: string; /** what sorting uses; missing values go last */ value?: (r: T) => number | string | undefined; show: (r: T) => ReactNode; left?: boolean }
/** A table that sorts by its headings. It scrolls inside its own box on a narrow screen. */
export function Table<T>({ rows, columns, id, first, label, more, limit, selected }: { rows: T[]; columns: Column<T>[]; id: (r: T) => string; /** heading to sort by at first, "-" for highest first */ first: string; label: string; /** opens below a row */ more?: (r: T) => ReactNode; limit?: number; selected?: string }) {
  const [sort, setSort] = useState(first), [open, setOpen] = useState<string>(), [all, setAll] = useState(false);
  const down = sort.startsWith("-"), key = sort.replace(/^-/, ""), by = columns.find((c) => c.key === key)?.value;
  const list = by ? [...rows].sort((a, b) => { const x = by(a), y = by(b); if (x === undefined || y === undefined) return (x === undefined ? 1 : 0) - (y === undefined ? 1 : 0); return (typeof x === "string" ? x.localeCompare(String(y)) : x - Number(y)) * (down ? -1 : 1); }) : rows;
  const shown = limit && !all ? list.slice(0, limit) : list;
  return (
    <>
      <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label={label}>
        <table className="w-full tabular-nums">
          <thead><tr className="text-xs text-muted">{columns.map((c) => <th key={c.key} aria-sort={key === c.key ? (down ? "descending" : "ascending") : undefined} className={cn("px-2 pb-1.5 font-medium whitespace-nowrap first:pl-0 last:pr-0", c.left ? "text-left" : "text-right")}>
            {c.value ? <button type="button" onClick={() => setSort(key === c.key ? (down ? c.key : `-${c.key}`) : c.left ? c.key : `-${c.key}`)} className="inline-flex items-center gap-0.5 hover:text-ink">{c.label}{key === c.key && (down ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />)}</button> : c.label}</th>)}</tr></thead>
          <tbody>{shown.map((r) => { const k = id(r), wide = open === k; return [
            <tr key={k} aria-current={selected === k || undefined} className={cn("border-t", selected === k && "bg-accent-soft")}>{columns.map((c, i) => <td key={c.key} className={cn("px-2 py-1.5 first:pl-0 last:pr-0", c.left ? "text-left" : "text-right whitespace-nowrap")}>{i === 0 && more ? <button type="button" aria-expanded={wide} onClick={() => setOpen(wide ? undefined : k)} className="text-left font-medium hover:text-accent hover:underline">{c.show(r)}</button> : c.show(r)}</td>)}</tr>,
            wide && more && <tr key={`${k}+`}><td colSpan={columns.length} className="bg-soft px-3 py-2.5 whitespace-normal">{more(r)}</td></tr>,
          ]; })}</tbody>
        </table>
      </div>
      {limit && rows.length > limit && <button type="button" onClick={() => setAll(!all)} className="mt-2 font-medium text-accent hover:underline">{all ? "Show fewer" : `Show all ${fmt(rows.length)}`}</button>}
    </>
  );
}
