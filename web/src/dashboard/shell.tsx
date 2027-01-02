/** What the dashboard and the daily report share: loading the scans, the top bar, and choosing a scan. */
import { ArrowLeft, ChevronLeft, ChevronRight, Moon, Sun } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { SCAN_FORMAT, type ScanCounts, type ScanEntry, type ScanIndex } from "../../../shared/scans.ts";
import { fetchJson, keep, when } from "../lib.ts";
import { Button, Empty } from "../ui.tsx";
import { usable } from "./model.ts";
import { link, REPO } from "./parts.tsx";

export function useIndex() {
  const [s, set] = useState<{ scans?: ScanEntry[]; failed?: boolean }>({}), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let on = true;
    fetchJson<ScanIndex>(`../data/scans/index.json?t=${Math.floor(Date.now() / 6e5)}-${attempt}`)
      .then((x) => { if (!Array.isArray(x?.scans)) throw new Error("not a list of scans"); if (on) set({ scans: usable(x.scans) }); })
      .catch((e) => { console.error(e); if (on) set((o) => ({ ...o, failed: true })); });
    return () => { on = false; };
  }, [attempt]);
  return { ...s, retry: useCallback(() => { set({}); setAttempt((n) => n + 1); }, []) };
}
/** The full counts of the scans in view. The page keeps showing the old ones until the new ones are here. */
export function useCounts(files: string[]) {
  const known = useRef(new Map<string, ScanCounts | null>()), [, redraw] = useState(0), want = files.join();
  const load = useCallback((again = false) => { for (const f of want.split(",").filter(Boolean)) if (again ? known.current.get(f) === null : !known.current.has(f)) {
    known.current.set(f, undefined as never);
    fetchJson<ScanCounts>(`../data/scans/${f}`).then((x) => { if (!(x?.v <= SCAN_FORMAT) || !x.places) throw new Error("unknown format"); known.current.set(f, x); }).catch((e) => { console.error(e); known.current.set(f, null); }).finally(() => redraw((n) => n + 1));
  } }, [want]);
  useEffect(() => load(), [load]);
  const get = (f?: string) => (f ? known.current.get(f) ?? undefined : undefined);
  return { get, loading: files.some((f) => known.current.get(f) === undefined), failed: files.some((f) => known.current.get(f) === null), retry: () => { load(true); redraw((n) => n + 1); } };
}

export function Header({ title }: { title: string }) {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const flip = () => { const d = !dark; setDark(d); document.documentElement.classList.toggle("dark", d); keep("ja.theme", d ? "dark" : "light"); };
  return (
    <header className="flex shrink-0 items-center gap-3 border-b bg-card px-4">
      <h1 className="py-3 text-base font-bold tracking-tight whitespace-nowrap"><span className="hidden sm:inline">Job Atlas </span>{title}</h1>
      <a href="../" className="ml-auto inline-flex items-center gap-1.5 font-medium text-muted hover:text-ink"><ArrowLeft className="size-4" />Back to jobs</a>
      <Button variant="ghost" size="icon" onClick={flip} aria-label={dark ? "Use light theme" : "Use dark theme"}>{dark ? <Sun /> : <Moon />}</Button>
    </header>
  );
}

/** Arrows and a list to open another scan. */
export function ScanPicker({ scans, i, onPick: pick }: { scans: ScanEntry[]; i: number; onPick: (i: number) => void }) {
  const scan = scans[i]!;
  return (
    <div className="flex items-center gap-1">
      <Button size="icon" className="size-8" aria-label="Previous scan" disabled={i === 0} onClick={() => pick(i - 1)}><ChevronLeft /></Button>
      <select aria-label="Scan" value={scan.id} onChange={(e) => pick(scans.findIndex((s) => s.id === e.target.value))} className="h-8 max-w-52 rounded-md border bg-card px-2 font-medium">{[...scans].reverse().map((s) => <option key={s.id} value={s.id}>{when(s.at)}</option>)}</select>
      <Button size="icon" className="size-8" aria-label="Next scan" disabled={i === scans.length - 1} onClick={() => pick(i + 1)}><ChevronRight /></Button>
      {i < scans.length - 1 && <Button size="sm" variant="ghost" onClick={() => pick(scans.length - 1)}>Latest</Button>}
    </div>
  );
}
/** Loading, nothing recorded yet, or nothing to be had. */
export function NoScans({ index: { scans, failed, retry }, what }: { index: ReturnType<typeof useIndex>; what: string }) {
  return <div className="h-full">{!scans && !failed ? <Empty title={`Loading the ${what}…`} /> : scans ? <Empty title="No scans yet"><p>The first one will show up here when it finishes.</p></Empty>
    : <Empty title={`The ${what}'s data is missing`}><p>The jobs aren't affected. Check your connection and try again, or read the <a className={link} href={`${REPO}/blob/main/history/README.md`}>history of all scans</a>.</p><Button className="mt-3" onClick={retry}>Try again</Button></Empty>}</div>;
}
