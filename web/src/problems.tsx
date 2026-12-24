import { Component, type ReactNode } from "react";
import type { Data } from "./lib.ts";
import { Button, buttonClass, Empty } from "./ui.tsx";

/** Shown in place of a page that crashed. The menu stays usable, and going to another address clears it. React logs the error itself. */
export class Boundary extends Component<{ at: string; children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  componentDidUpdate(old: { at: string }) { if (this.state.broken && old.at !== this.props.at) this.setState({ broken: false }); }
  render() {
    if (!this.state.broken) return this.props.children;
    return <Empty title="This page stopped working"><p>Reload it, or start again from the job list. Your saved jobs are safe.</p><div className="mt-3 flex justify-center gap-2"><Button variant="solid" onClick={() => location.reload()}>Reload</Button><a className={buttonClass()} href="#/jobs">Go to all jobs</a></div></Empty>;
  }
}

/** One line under the menu for anything that is missing while the rest works. */
export function Notices({ data, unsaved }: { data: Data; unsaved: boolean }) {
  const line = "flex flex-wrap items-center gap-x-3 gap-y-1 border-b bg-maybe-soft px-4 py-2 text-maybe";
  const parts = [...data.missing, ...(data.us === "failed" ? ["US jobs"] : []), ...(data.rest === "failed" ? ["companies without open jobs"] : [])];
  return (
    <div role="status">
      {parts.length > 0 && !data.error && <p className={line}><span>Couldn't load: {parts.join(", ")}. Everything else is shown.</span><Button size="sm" disabled={data.retrying} onClick={data.retry}>{data.retrying ? "Trying again…" : "Try again"}</Button></p>}
      {unsaved && <p className={line}>Your browser isn't letting this site save anything, so saved jobs and settings will be lost when you close the page.</p>}
    </div>
  );
}
