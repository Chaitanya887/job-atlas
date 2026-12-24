import { flexRender, getCoreRowModel, getSortedRowModel, useReactTable, type ColumnDef, type SortingState } from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn, fmt } from "./lib.ts";

declare module "@tanstack/react-table" { interface ColumnMeta<TData, TValue> { className?: string }
  interface TableMeta<TData> { more: (r: TData) => React.ReactNode } }

interface Props<T> {
  rows: T[]; columns: ColumnDef<T, any>[]; grid: string; rowHeight: number; label: string;
  sort: string; onSort: (s: string) => void; getId: (r: T) => string; selected?: string; onOpen: (r: T) => void; mobile: (r: T, more: React.ReactNode) => React.ReactNode; compact: boolean; resetKey: string;
  /** Columns used for sorting only. */ hidden?: string[];
  /** Show one row per group: the first in the current order, with a button for the rest. */ groupBy?: (r: T) => string;
}
/** Sortable, virtualised table. Only the visible rows are in the page. Shift-click a header to sort by several columns. */
export function DataTable<T>({ rows, columns, grid, rowHeight, label, sort, onSort, getId, selected, onOpen, mobile, compact, resetKey, hidden, groupBy }: Props<T>) {
  // Must keep its identity between renders: a new array makes the table re-sort, and it would never settle.
  const sorting = useMemo<SortingState>(() => sort.split(",").filter(Boolean).map((s) => ({ id: s.replace(/^-/, ""), desc: s.startsWith("-") })), [sort]);
  const columnVisibility = useMemo(() => Object.fromEntries((hidden ?? []).map((h) => [h, false])), [hidden]);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const table = useReactTable({
    data: rows, columns, getRowId: getId, state: { sorting, columnVisibility }, sortDescFirst: false, enableSortingRemoval: false /* a third click would only bring back the default order, which can be the one just left */, autoResetPageIndex: false, defaultColumn: { sortingFn: "basic" },
    onSortingChange: (u) => { const next = typeof u === "function" ? u(sorting) : u; onSort(next.map((s) => (s.desc ? "-" : "") + s.id).join(",")); },
    getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(),
  });
  const sorted = table.getRowModel().rows;
  const { model, sizes } = useMemo(() => {
    if (!groupBy) return { model: sorted, sizes: undefined };
    const groups = Map.groupBy(sorted, (r) => groupBy(r.original));
    return { model: [...groups].flatMap(([k, rs]) => (opened.has(k) ? rs : rs.slice(0, 1))), sizes: new Map([...groups].map(([k, rs]) => [rs[0]!.id, { k, more: rs.length - 1 }])) };
  }, [sorted, groupBy, opened]);
  const more = (r: T) => {
    const g = sizes?.get(getId(r));
    if (!g?.more) return null;
    const on = opened.has(g.k);
    return <button type="button" data-stop aria-expanded={on} onClick={() => setOpened((s) => { const n = new Set(s); on ? n.delete(g.k) : n.add(g.k); return n; })} className="shrink-0 rounded bg-soft px-1.5 text-xs font-medium text-ink hover:text-accent">{on ? "Show one" : `+ ${fmt(g.more)} more`}</button>;
  };
  table.options.meta = { more };
  const box = useRef<HTMLDivElement>(null);
  const v = useVirtualizer({ count: model.length, getScrollElement: () => box.current, estimateSize: () => rowHeight, overscan: 12 });
  useEffect(() => { v.measure(); }, [rowHeight, v]);
  useEffect(() => { box.current?.scrollTo({ top: 0 }); }, [resetKey, sort]);
  return (
    <div role="table" aria-label={label} aria-rowcount={model.length} className="flex h-full min-h-0 flex-col">
      {!compact && (
        <div role="row" className="grid shrink-0 items-center gap-3 overflow-hidden border-b bg-soft px-4 text-xs font-medium whitespace-nowrap text-muted [scrollbar-gutter:stable]" style={{ gridTemplateColumns: grid }}>
          {table.getHeaderGroups()[0]!.headers.map((h) => {
            const dir = h.column.getIsSorted();
            return (
              <div key={h.id} role="columnheader" aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none"} className={h.column.columnDef.meta?.className}>
                {h.column.getCanSort()
                  ? <button type="button" onClick={h.column.getToggleSortingHandler()} className={cn("inline-flex h-9 items-center gap-1 hover:text-ink", dir && "text-accent")}>{flexRender(h.column.columnDef.header, h.getContext())}{dir === "asc" ? <ArrowUp className="size-3.5" /> : dir === "desc" ? <ArrowDown className="size-3.5" /> : null}</button>
                  : flexRender(h.column.columnDef.header, h.getContext())}
              </div>
            );
          })}
        </div>
      )}
      <div ref={box} role="rowgroup" className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
        <div className="relative" style={{ height: v.getTotalSize() }}>
          {v.getVirtualItems().map((item) => {
            const row = model[item.index]!;
            const cls = cn("absolute inset-x-0 cursor-pointer border-b bg-card px-4 hover:bg-soft", selected === row.id && "bg-accent-soft hover:bg-accent-soft");
            const pos = { height: item.size, transform: `translateY(${item.start}px)` };
            const open = (e: React.MouseEvent) => { if (!(e.target as HTMLElement).closest("a,button[data-stop]")) onOpen(row.original); };
            return compact
              ? <div key={row.id} role="row" aria-rowindex={item.index + 1} className={cls} style={pos} onClick={open}><div role="cell">{mobile(row.original, more(row.original))}</div></div>
              : <div key={row.id} role="row" aria-rowindex={item.index + 1} className={cn(cls, "grid items-center gap-3")} style={{ ...pos, gridTemplateColumns: grid }} onClick={open}>
                  {row.getVisibleCells().map((c) => <div key={c.id} role="cell" className={cn("min-w-0", c.column.columnDef.meta?.className)}>{flexRender(c.column.columnDef.cell, c.getContext())}</div>)}
                </div>;
          })}
        </div>
      </div>
    </div>
  );
}
