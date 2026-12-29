import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { cn, fmt } from "../lib.ts";
import { ticks, type Day } from "./model.ts";

export const shortDay = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
export const num = (n?: number) => (n === undefined ? "–" : fmt(n));
export const signed = (n?: number) => (n === undefined ? "–" : n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : "0");
const compact = (n: number, big: boolean) => (big ? `${(n / 1000).toLocaleString("en", { maximumFractionDigits: 1 })}K` : fmt(n));

function useWidth() {
  const ref = useRef<HTMLDivElement>(null), [w, set] = useState(0);
  useLayoutEffect(() => { const el = ref.current!, o = new ResizeObserver(() => set(el.clientWidth)); set(el.clientWidth); o.observe(el); return () => o.disconnect(); }, []);
  return [ref, w] as const;
}

const H = 190, TOP = 14, BOTTOM = 22, RIGHT = 14;
/** The shared frame: axis, dates, and a readout for the day under the pointer. Arrow keys move it too. */
interface Geometry { x: (i: number) => number; y: (v: number) => number; slot: number; at?: number; right: number }
function Plot({ days, label, marks, tip, draw, height = H }: { days: Day[]; label: string; marks: number[]; tip: (d: Day) => ReactNode; draw: (g: Geometry) => ReactNode; height?: number }) {
  const [ref, w] = useWidth(), [at, setAt] = useState<number>();
  const lo = marks[0]!, hi = marks.at(-1)!, big = Math.max(Math.abs(lo), Math.abs(hi)) >= 10_000;
  const text = marks.map((m) => compact(Math.abs(m), big)), left = Math.max(...text.map((t) => t.length)) * 7 + 10;
  const slot = Math.max(0, w - left - RIGHT) / Math.max(1, days.length), x = (i: number) => left + slot * (i + 0.5), y = (v: number) => TOP + (1 - (v - lo) / (hi - lo)) * (height - TOP - BOTTOM);
  const every = Math.max(1, Math.ceil(days.length / Math.max(1, Math.floor((w - left) / 64)))), current = at !== undefined && at < days.length ? at : undefined;
  const move = (e: PointerEvent) => { const i = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - left) / slot); setAt(Math.min(days.length - 1, Math.max(0, i))); };
  const key = (e: KeyboardEvent) => {
    const to = { ArrowLeft: (current ?? days.length) - 1, ArrowRight: (current ?? days.length - 2) + 1, Home: 0, End: days.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); setAt(Math.min(days.length - 1, Math.max(0, to))); } else if (e.key === "Escape") setAt(undefined);
  };
  return (
    <div ref={ref} className="relative" style={{ height }}>
      {w > 0 && <div role="group" aria-label={`${label}. Use the left and right arrow keys to read each day.`} tabIndex={0} onKeyDown={key} onFocus={() => setAt((i) => i ?? days.length - 1)} onBlur={() => setAt(undefined)} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(undefined)} className="absolute inset-0 touch-pan-y">
        <svg width={w} height={height} aria-hidden className="block">
          {marks.map((m, i) => <g key={m}><line x1={left} x2={w - RIGHT} y1={y(m)} y2={y(m)} stroke={m === 0 && lo < 0 ? "var(--muted)" : "var(--line)"} /><text x={left - 6} y={y(m) + 4} textAnchor="end" fontSize={11} fill="var(--muted)" className="tabular-nums">{text[i]}</text></g>)}
          {days.map((d, i) => (days.length - 1 - i) % every === 0 && <text key={d.day} x={x(i)} y={height - 5} textAnchor={x(i) > w - 26 ? "end" : "middle"} fontSize={11} fill="var(--muted)">{shortDay(d.day)}</text>)}
          {current !== undefined && <line x1={x(current)} x2={x(current)} y1={TOP} y2={height - BOTTOM} stroke="var(--muted)" />}
          {draw({ x, y, slot, at: current, right: w - RIGHT })}
        </svg>
      </div>}
      {current !== undefined && <div role="status" className="pointer-events-none absolute top-0 z-10 rounded-md border bg-card px-2.5 py-1.5 text-[13px] whitespace-nowrap shadow-md" style={x(current) > w / 2 ? { right: w - x(current) + 10 } : { left: x(current) + 10 }}><p className="text-xs text-muted">{shortDay(days[current]!.day)}</p>{tip(days[current]!)}</div>}
    </div>
  );
}
const Key = ({ c, children }: { c: string; children: ReactNode }) => <span className="inline-flex items-center gap-1.5"><span aria-hidden className={cn("size-2.5 rounded-[3px]", c)} />{children}</span>;
const Line = ({ c, name, value }: { c: string; name: string; value: ReactNode }) => <p className="flex items-center gap-2"><span aria-hidden className={cn("h-0.5 w-3 rounded", c)} /><strong className="tabular-nums">{value}</strong><span className="text-muted">{name}</span></p>;

/** Added above the line, removed below it. */
export function Changes({ days }: { days: Day[] }) {
  if (!days.some((d) => d.added !== undefined)) return <Nothing />;
  const up = Math.max(1, ...days.map((d) => d.added ?? 0)), down = Math.max(1, ...days.map((d) => d.removed ?? 0)), marks = ticks(-down, up);
  const bar = (x: number, w: number, y0: number, y1: number) => { const h = Math.abs(y1 - y0), r = Math.min(4, w / 2, h), s = y1 < y0 ? -1 : 1; return `M${x},${y0}V${y1 - s * r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 - s * r}V${y0}Z`; };
  return (
    <>
      <p className="mb-1 flex gap-4 text-xs text-muted"><Key c="bg-c1">Added</Key><Key c="bg-c2">Removed</Key></p>
      <Plot days={days} label="Jobs added and removed per day" marks={marks.includes(0) ? marks : [...marks, 0].sort((a, b) => a - b)}
        tip={(d) => <><Line c="bg-c1" name="added" value={signed(d.added)} /><Line c="bg-c2" name="removed" value={d.removed === undefined ? "–" : signed(-d.removed)} />{d.partial && <p className="text-xs text-muted">One scan that day didn't record this.</p>}</>}
        draw={({ x, y, slot, at }) => { const w = Math.min(24, Math.max(1, slot - 2)); return days.map((d, i) => d.added !== undefined && <g key={d.day} opacity={at === undefined || at === i ? 1 : 0.55}>{d.added > 0 && <path d={bar(x(i) - w / 2, w, y(0) - 1, y(d.added))} fill="var(--c1)" />}{!!d.removed && <path d={bar(x(i) - w / 2, w, y(0) + 1, y(-d.removed))} fill="var(--c2)" />}</g>); }} />
    </>
  );
}
const Nothing = () => <p className="py-8 text-center text-muted">Not recorded for these days.</p>;

/** Consecutive known days are joined. A day without a number leaves a gap. */
function pieces(days: Day[]) {
  const out: { i: number; v: number }[][] = []; let run: { i: number; v: number }[] = [];
  days.forEach((d, i) => { if (d.total === undefined) { if (run.length) out.push(run); run = []; } else run.push({ i, v: d.total }); });
  return run.length ? [...out, run] : out;
}
export function Trend({ days, label, unit = "jobs", height }: { days: Day[]; label: string; unit?: string; height?: number }) {
  const known = days.map((d) => d.total).filter((x) => x !== undefined);
  if (!known.length) return <Nothing />;
  const lo = Math.min(...known), hi = Math.max(...known), marks = ticks(lo, hi).filter((t, _, all) => t >= 0 || all[0]! >= 0);
  return <Plot days={days} label={label} marks={marks} height={height} tip={(d) => <Line c="bg-c1" name={unit} value={num(d.total)} />}
    draw={({ x, y, at }) => { const runs = pieces(days), last = runs.at(-1)!.at(-1)!, dot = at !== undefined && days[at]?.total !== undefined ? { i: at, v: days[at]!.total! } : last;
      return <>{runs.map((r) => (r.length > 1 ? <polyline key={r[0]!.i} points={r.map((p) => `${x(p.i)},${y(p.v)}`).join(" ")} fill="none" stroke="var(--c1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" /> : <circle key={r[0]!.i} cx={x(r[0]!.i)} cy={y(r[0]!.v)} r={2.5} fill="var(--c1)" />))}<circle cx={x(dot.i)} cy={y(dot.v)} r={4.5} fill="var(--c1)" stroke="var(--card)" strokeWidth={2} /></>; }} />;
}
/** A small trend without axes. The numbers beside it carry the values. */
export function Spark({ days, className }: { days: Day[]; className?: string }) {
  const known = days.map((d) => d.total).filter((x) => x !== undefined);
  if (known.length < 2) return <span className={cn("block", className)} />;
  const lo = Math.min(...known), hi = Math.max(...known), x = (i: number) => 2 + (i / Math.max(1, days.length - 1)) * 96, y = (v: number) => (hi === lo ? 12 : 21 - ((v - lo) / (hi - lo)) * 18);
  return <svg aria-hidden viewBox="0 0 100 24" preserveAspectRatio="none" className={cn("block h-6 w-20", className)}>{pieces(days).map((r) => <polyline key={r[0]!.i} points={(r.length > 1 ? r : [r[0]!, { ...r[0]!, i: r[0]!.i + 0.3 }]).map((p) => `${x(p.i)},${y(p.v)}`).join(" ")} fill="none" stroke="var(--c1)" strokeWidth={1.75} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />)}</svg>;
}

/** Bars from one line, longest first unless the order means something. */
export function Bars({ rows, note }: { rows: { key: string; label: string; help?: string; value: number; added?: number }[]; note?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value)), sum = rows.reduce((n, r) => n + r.value, 0);
  if (!sum) return <p className="text-muted">None.</p>;
  return (
    <table className="w-full tabular-nums"><thead className="sr-only"><tr><th>Kind</th><th>Jobs</th><th>New in this scan</th></tr></thead><tbody>{rows.map((r) => (
      <tr key={r.key} title={`${r.label}: ${fmt(r.value)} jobs, ${Math.round((r.value / sum) * 100)}% of these${r.help ? `. ${r.help}` : ""}`} className="hover:bg-soft">
        <th scope="row" className="py-1 pr-3 text-left font-normal"><span className="block">{r.label}</span><span aria-hidden className="mt-0.5 block h-2 rounded-r-[4px] bg-c1" style={{ width: `${Math.max(r.value ? 0.6 : 0, (r.value / max) * 100)}%` }} /></th>
        <td className="w-14 text-right align-top leading-6 font-medium">{fmt(r.value)}</td><td className="w-14 text-right align-top leading-6 text-muted">{r.added === undefined ? "–" : r.added ? `+${fmt(r.added)}` : "0"}</td>
      </tr>))}</tbody>{note && <tfoot><tr><td colSpan={3} className="pt-1 text-xs text-muted">{note}</td></tr></tfoot>}</table>
  );
}
export { Key };
