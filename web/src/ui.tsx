import { cva, type VariantProps } from "class-variance-authority";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { Visa } from "../../shared/types.ts";
import { cn, fmt, VISA } from "./lib.ts";

const button = cva("inline-flex items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-colors disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0", {
  variants: {
    variant: { solid: "bg-accent text-accent-ink hover:opacity-90", outline: "border bg-card hover:bg-soft", ghost: "text-muted hover:bg-soft hover:text-ink", on: "border border-accent bg-accent-soft text-accent" },
    size: { md: "h-9 px-3.5", sm: "h-8 px-2.5 text-[13px]", icon: "size-9" },
  },
  defaultVariants: { variant: "outline", size: "md" },
});
export const buttonClass = button;
export const Button = ({ className, variant, size, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button>) => <button type="button" className={cn(button({ variant, size }), className)} {...p} />;

export const Badge = ({ className, children, title }: { className?: string; children: ReactNode; title?: string }) => <span title={title} className={cn("inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap", className)}>{children}</span>;
export const VisaBadge = ({ visa }: { visa: Visa }) => <Badge className={VISA[visa.s].tone} title={VISA[visa.s].help}>{VISA[visa.s].label}</Badge>;

export function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div className="relative min-w-0 flex-1">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
      <input aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-full rounded-md border bg-card pr-9 pl-9 placeholder:text-muted" />
      {value && <button type="button" aria-label="Clear search" onClick={() => onChange("")} className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted hover:text-ink"><X className="size-4" /></button>}
    </div>
  );
}

export interface Option { value: string; label: string; count: number; group?: string; help?: string }
export function Facet({ title, options, selected, onChange, searchable, open: initial = true, find = "Find a country" }: { title: string; options: Option[]; selected: string[]; onChange: (v: string[]) => void; searchable?: boolean; open?: boolean; find?: string }) {
  const [open, setOpen] = useState(initial);
  const [q, setQ] = useState("");
  const shown = options.filter((o) => (o.count > 0 || selected.includes(o.value)) && (!q || o.label.toLowerCase().includes(q.toLowerCase())));
  const toggle = (v: string) => onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]);
  const groups = [...new Set(shown.map((o) => o.group))];
  return (
    <section className="border-b py-3 last:border-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center justify-between py-0.5 font-semibold">
        <span>{title}{selected.length > 0 && <span className="ml-1.5 font-medium text-accent">{selected.length}</span>}</span>
        <ChevronDown className={cn("size-4 text-muted transition-transform", !open && "-rotate-90")} />
      </button>
      {open && (
        <div className="mt-2">
          {searchable && <input aria-label={`Find in ${title}`} placeholder={find} value={q} onChange={(e) => setQ(e.target.value)} className="mb-2 h-8 w-full rounded-md border bg-card px-2.5 text-[13px] placeholder:text-muted" />}
          <div className={cn(searchable && "max-h-72 overflow-y-auto pr-1")}>
            {groups.map((g) => {
              const items = shown.filter((o) => o.group === g), values = items.map((o) => o.value), all = values.every((v) => selected.includes(v));
              return (
                <div key={g ?? ""} role="group" aria-label={g ?? title}>
                  {g && <button type="button" onClick={() => onChange(all ? selected.filter((v) => !values.includes(v)) : [...new Set([...selected, ...values])])} className="mt-2 mb-0.5 text-xs font-medium text-muted hover:text-accent">{g} <span className="font-normal">({all ? "clear" : "select all"})</span></button>}
                  {items.map((o) => {
                    const on = selected.includes(o.value);
                    return (
                      <label key={o.value} title={o.help} className="relative flex cursor-pointer items-center gap-2 rounded py-1 hover:text-accent">
                        <input type="checkbox" checked={on} onChange={() => toggle(o.value)} className="peer sr-only" />
                        <span aria-hidden className={cn("grid size-4 shrink-0 place-items-center rounded-[4px] border bg-card peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent", on && "border-accent bg-accent text-accent-ink")}>{on && <Check className="size-3" strokeWidth={3} />}</span>
                        <span className="min-w-0 flex-1 truncate">{o.label}</span>
                        <span className="text-xs text-muted tabular-nums">{fmt(o.count)}</span>
                      </label>
                    );
                  })}
                </div>
              );
            })}
            {!shown.length && <p className="py-1 text-muted">Nothing matches</p>}
          </div>
        </div>
      )}
    </section>
  );
}

export function Toggle({ label, help, checked, onChange }: { label: string; help: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="relative flex cursor-pointer items-start gap-3 py-2">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span className="min-w-0 flex-1"><span className="block font-semibold">{label}</span><span className="block text-xs text-muted">{help}</span></span>
      <span aria-hidden className={cn("mt-0.5 h-5 w-9 shrink-0 rounded-full border bg-soft p-0.5 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent", checked && "border-accent bg-accent")}><span className={cn("block size-3.5 rounded-full bg-muted transition-transform", checked && "translate-x-4 bg-accent-ink")} /></span>
    </label>
  );
}

export function Sheet({ open, onClose, title, side = "right", children }: { open: boolean; onClose: () => void; title: string; side?: "left" | "right"; children: ReactNode }) {
  return (
    <Dialog.Root open={open} onOpenChange={(v) => !v && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content aria-describedby={undefined} className={cn("fixed inset-y-0 z-50 flex w-full max-w-md flex-col bg-card shadow-xl", side === "left" ? "left-0 max-w-xs" : "right-0")}>
          <div className="flex items-center justify-between border-b px-4 py-2.5">
            <Dialog.Title className="font-semibold">{title}</Dialog.Title>
            <Dialog.Close className={button({ variant: "ghost", size: "icon" })} aria-label="Close"><X /></Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const hue = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
/** Site icon when the website is known, otherwise the first letter. */
export function Logo({ name, website, className }: { name: string; website?: string; className?: string }) {
  const [bad, setBad] = useState(false);
  const host = website ? new URL(website).hostname : "";
  return host && !bad
    ? <img src={`https://icons.duckduckgo.com/ip3/${host}.ico`} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} className={cn("size-8 shrink-0 rounded-md border bg-white object-contain p-0.5", className)} />
    : <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-md text-sm font-semibold text-white", className)} style={{ background: `oklch(0.52 0.07 ${hue(name)})` }}>{([...name.trim()][0] ?? "?").toUpperCase()}</span>;
}
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="grid h-full place-content-center justify-items-center gap-2 p-8 text-center"><p className="text-base font-semibold">{title}</p><div className="max-w-sm text-muted">{children}</div></div>;
