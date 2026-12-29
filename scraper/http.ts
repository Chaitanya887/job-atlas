const UA = "job-atlas/1.0 (+public job-board reader)";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export class HttpError extends Error { constructor(public status: number, url: string) { super(`HTTP ${status} ${url}`); } }

/** After a 429 every request to that service waits, not only the one that was refused. */
const pausedUntil = new Map<string, number>();
const service = (url: string) => new URL(url).hostname.split(".").slice(-2).join(".");

/** Services that refuse quick bursts: least time between two requests, in ms. */
const GAP: Record<string, number> = { "workable.com": 1500, "myworkdayjobs.com": 1500, "himalayas.app": 400, "amazon.jobs": 400, "atlassian.com": 1000, "deel.com": 300, "4dayweek.io": 1100, "jobicy.com": 1000, "ycombinator.com": 200, "wikidata.org": 1000 };
const nextSlot = new Map<string, number>();
async function takeTurn(host: string) {
  const gap = GAP[host];
  if (!gap) return;
  const at = Math.max(Date.now(), nextSlot.get(host) ?? 0);
  nextSlot.set(host, at + gap);
  await sleep(at - Date.now());
}

type Init = RequestInit & { timeout?: number };
async function request<T>(url: string, init: Init, tries: number, read: (r: Response) => Promise<T>): Promise<T> {
  const host = service(url);
  for (let attempt = 1; ; attempt++) {
    const wait = (pausedUntil.get(host) ?? 0) - Date.now();
    if (wait > 0) await sleep(wait + Math.random() * 500);
    await takeTurn(host);
    try {
      const res = await fetch(url, { ...init, headers: { "User-Agent": UA, ...init.headers }, signal: AbortSignal.timeout(init.timeout ?? 30_000) });
      if (res.ok) return await read(res);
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
export const getText = (url: string, init: Init = {}, tries = 3) => request(url, init, tries, (r) => r.text());
export const getBytes = (url: string, init: Init = {}, tries = 3) => request(url, init, tries, async (r) => new Uint8Array(await r.arrayBuffer()));
/** Closed accounts answer with "OK" and send us on to a login or home page, so a web page after a redirect is no answer. */
export const getJson = async (url: string, init: Init = {}, tries = 3): Promise<any> => {
  const { text, page } = await request(url, init, tries, async (r) => ({ text: await r.text(), page: r.redirected && /html/.test(r.headers.get("content-type") ?? "") ? new URL(r.url) : undefined }));
  if (page) throw new Error(`redirected to a web page: ${page.hostname}${page.pathname}`);
  return JSON.parse(text);
};

/** Runs at most n at a time. */
export async function pool<T>(items: T[], n: number, fn: (x: T, i: number) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; await fn(items[k]!, k); } }));
}
