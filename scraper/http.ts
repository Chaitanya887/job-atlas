const UA = "job-atlas/1.0 (+public job-board reader)";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export class HttpError extends Error { constructor(public status: number, url: string) { super(`HTTP ${status} ${url}`); } }

/** After a 429 every request to that service waits, not only the one that was refused. */
const pausedUntil = new Map<string, number>();
const service = (url: string) => new URL(url).hostname.split(".").slice(-2).join(".");

/** Services that refuse quick bursts: least time between two requests, in ms. */
const GAP: Record<string, number> = { "workable.com": 1500, "myworkdayjobs.com": 1500, "himalayas.app": 400, "amazon.jobs": 400 };
const nextSlot = new Map<string, number>();
async function takeTurn(host: string) {
  const gap = GAP[host];
  if (!gap) return;
  const at = Math.max(Date.now(), nextSlot.get(host) ?? 0);
  nextSlot.set(host, at + gap);
  await sleep(at - Date.now());
}

export async function getText(url: string, init: RequestInit = {}, tries = 3): Promise<string> {
  const host = service(url);
  for (let attempt = 1; ; attempt++) {
    const wait = (pausedUntil.get(host) ?? 0) - Date.now();
    if (wait > 0) await sleep(wait + Math.random() * 500);
    await takeTurn(host);
    try {
      const res = await fetch(url, { ...init, headers: { "User-Agent": UA, ...init.headers }, signal: AbortSignal.timeout(30_000) });
      if (res.ok) return await res.text();
      await res.body?.cancel();
      if (res.status === 429) pausedUntil.set(host, Date.now() + Math.min(120, Number(res.headers.get("retry-after")) || 15 * attempt) * 1000);
      if (res.status !== 429 && res.status < 500) throw new HttpError(res.status, url);
      if (attempt >= tries) throw new HttpError(res.status, url);
    } catch (e) {
      if (e instanceof HttpError && (e.status < 500 && e.status !== 429 || attempt >= tries)) throw e;
      if (attempt >= tries) throw e;
    }
    await sleep(800 * attempt + Math.random() * 400);
  }
}
export const getJson = async (url: string, init?: RequestInit): Promise<any> => JSON.parse(await getText(url, init));

/** Runs at most n at a time. */
export async function pool<T>(items: T[], n: number, fn: (x: T, i: number) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; await fn(items[k]!, k); } }));
}
