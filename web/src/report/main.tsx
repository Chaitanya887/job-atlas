import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { live } from "../../../shared/scans.ts";
import { Safe } from "../dashboard/parts.tsx";
import { Header, NoScans, ScanPicker, useCounts, useIndex } from "../dashboard/shell.tsx";
import "../index.css";
import { setParams, useRoute } from "../lib.ts";
import { Button } from "../ui.tsx";
import { Report } from "./view.tsx";

function Page() {
  const { params } = useRoute(), index = useIndex(), scans = index.scans, asked = scans?.findIndex((s) => s.id === params.get("scan")) ?? -1;
  const i = asked < 0 ? (scans?.length ?? 0) - 1 : asked, scan = scans?.[i];
  const before = scan && scans!.filter((s) => s.at < scan.at && s.file && live(s)).at(-1), counts = useCounts([scan?.file, before?.file].filter((f) => f !== undefined));
  if (!scans || !scan) return <NoScans index={index} what="report" />;
  return (
    <main className="relative h-full overflow-y-auto"><div className="mx-auto grid max-w-3xl gap-4 px-4 py-5">
      <ScanPicker scans={scans} i={i} onPick={(k) => setParams("", new URLSearchParams(k === scans.length - 1 ? {} : { scan: scans[k]!.id }))} />
      {counts.failed && <p role="status" className="flex flex-wrap items-center gap-3 rounded-md bg-maybe-soft px-3 py-2 text-maybe">Some of this scan's details didn't load.<Button size="sm" onClick={counts.retry}>Try again</Button></p>}
      <Report scans={scans} scan={scan} newest={i === scans.length - 1} counts={counts.get(scan.file)} before={counts.get(before?.file)} loading={counts.loading} at={scan.id + counts.loading} />
    </div></main>
  );
}
createRoot(document.getElementById("root")!).render(<StrictMode><div className="flex h-dvh flex-col overflow-hidden"><Header title="Daily report" /><div className="min-h-0 flex-1"><Safe at=""><Page /></Safe></div></div></StrictMode>);
