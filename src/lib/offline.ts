// Saves the whole site in the browser's cache, for reading without a connection.
//
// The page does the downloading, not the service worker (public/sw.js), which a
// browser may stop after a few minutes. Every page load carries on where the
// last one was cut off, so following a link in the middle of it costs nothing.
// See docs/offline.md.

// What scripts/build-offline.mjs writes to /offline.json.
type SavedFile = [path: string, hash: string, bytes: number];
type FileList = Record<'site' | 'pages' | 'figures', SavedFile[]>;

// Kept in the cache, beside the files it describes.
interface SaveRecord {
  /** Everything has been saved at least once. */
  complete: boolean;
  /** When the copy was last known to match the site, in milliseconds. */
  checked: number;
  /** Address to content hash. */
  files: Record<string, string>;
}

export interface Progress {
  message: string;
  // Bytes, while downloading.
  done?: number;
  total?: number;
}
type Report = (progress: Progress) => void;

const SETTING = 'offline';
const CACHE = 'handbooks';
const RECORD = '/offline-record';
const LOCK = 'offline';
const AT_ONCE = 6;
const RECORD_EVERY = 25; // files
const CHECK_EVERY = 6 * 60 * 60 * 1000;
const RETRY_AFTER = 30_000;
const NOT_FINISHED = 'Not finished. It carries on when the connection is back.';

let stop = new AbortController();
let running: AbortSignal | undefined;
let retry: ReturnType<typeof setTimeout> | undefined;

export const isSupported = () => 'serviceWorker' in navigator && 'caches' in globalThis && 'locks' in navigator;

export function isOn(): boolean {
  try {
    return localStorage.getItem(SETTING) === 'on';
  } catch {
    return false;
  }
}

/** The header tells the service worker to let the request through to the network. */
async function download(path: string, signal?: AbortSignal): Promise<Response> {
  const response = await fetch(path, { signal, cache: 'no-cache', priority: 'low', headers: { 'Offline-Save': '1' } });
  // A browser refuses to open a page from a saved redirect.
  if (!response.ok || response.redirected) throw new Error(`${path}: ${response.status}`);
  return response;
}

const listFiles = async (signal?: AbortSignal): Promise<FileList> => (await download('/offline.json', signal)).json();
const bytesIn = (files: SavedFile[]) => files.reduce((sum, [, , bytes]) => sum + bytes, 0);

/** Bytes the whole site takes. */
export const downloadSize = async () => bytesIn(Object.values(await listFiles()).flat());

const savedMessage = (checked: number) =>
  `Saved. The handbooks open and search without a connection. Last checked for changes on ${new Date(checked).toLocaleDateString(undefined, { dateStyle: 'medium' })}.`;

async function save(report: Report, signal: AbortSignal): Promise<void> {
  await navigator.serviceWorker.register('/sw.js');
  const cache = await caches.open(CACHE);
  const record: SaveRecord = (await (await cache.match(RECORD))?.json()) ?? { complete: false, checked: 0, files: {} };
  const writeRecord = () => cache.put(RECORD, Response.json(record));
  if (record.complete) {
    report({ message: savedMessage(record.checked) });
    if (Date.now() - record.checked < CHECK_EVERY) return;
  }

  let failure: Error | undefined;
  let done = 0;
  let total = 0;
  try {
    const list = await listFiles(signal);
    const all = Object.values(list).flat();
    const cached = new Set((await cache.keys()).map((request) => new URL(request.url).pathname));
    const isMissing = ([path, hash]: SavedFile) => record.files[path] !== hash || !cached.has(path);
    total = bytesIn(all);
    done = total - bytesIn(all.filter(isMissing));
    const message = record.complete ? 'Updating the saved copy. You can keep reading.' : 'Saving. You can keep reading; it carries on from page to page.';

    // The first time, the text comes before the figures, so a copy cut short is
    // of some use. In an update the pages come last, so none is saved before
    // what it needs.
    const groups = record.complete ? [list.site, list.figures, list.pages] : [list.site, list.pages, list.figures];
    let count = 0;
    for (const group of groups) {
      const queue = group.filter(isMissing);
      const work = async () => {
        for (let file = queue.shift(); file; file = queue.shift()) {
          const [path, hash, bytes] = file;
          try {
            await cache.put(path, await download(path, signal));
          } catch (error) {
            failure ??= error instanceof Error ? error : new Error(String(error));
            queue.length = 0;
            return;
          }
          record.files[path] = hash;
          done += bytes;
          report({ message, done, total });
          if (++count % RECORD_EVERY === 0) await writeRecord();
        }
      };
      await Promise.all(Array.from({ length: AT_ONCE }, work));
      if (failure) throw failure;
    }

    // A new version of the site that came out meanwhile would leave a mix of the two.
    if (count > 0 && JSON.stringify(await listFiles(signal)) !== JSON.stringify(list)) {
      await writeRecord();
      return await save(report, signal);
    }

    const wanted = new Map(all.map(([path, hash]) => [path, hash]));
    for (const path of cached) if (!wanted.has(path) && path !== RECORD) await cache.delete(path);
    Object.assign(record, { complete: true, checked: Date.now(), files: Object.fromEntries(wanted) });
    await writeRecord();
    report({ message: savedMessage(record.checked) });
  } catch (error) {
    if (signal.aborted) return; // turned off
    const isFull = error instanceof DOMException && error.name === 'QuotaExceededError';
    if (!isFull) retry = setTimeout(() => sync(report), RETRY_AFTER);
    if (record.complete) report({ message: savedMessage(record.checked) });
    else if (isFull) report({ message: 'There is not enough room on this device to save everything. What fitted is kept.' });
    else report({ message: NOT_FINISHED, ...(total > 0 && { done, total }) });
    await writeRecord().catch(() => {}); // a full disk may refuse this too
  }
}

/** Saves what is missing or has changed. Does nothing unless the option is on. */
export async function sync(report: Report) {
  clearTimeout(retry);
  if (!isSupported() || !isOn()) return;
  const { signal } = stop;
  if (running === signal) return;
  running = signal;
  try {
    const { held } = await navigator.locks.query();
    if (held?.some((lock) => lock.name === LOCK)) report({ message: 'Being saved from another tab.' });
    // One tab at a time; a tab that waited finds the work done.
    await navigator.locks.request(LOCK, { signal }, () => (isOn() ? save(report, signal) : undefined));
  } catch (error) {
    if (signal.aborted) return;
    // Fetching sw.js failed: no connection, rather than a browser that refuses.
    if (error instanceof TypeError) {
      retry = setTimeout(() => sync(report), RETRY_AFTER);
      report({ message: NOT_FINISHED });
    } else {
      report({ message: 'This browser does not let the site save files. A private window may be the reason.' });
    }
  } finally {
    if (running === signal) running = undefined;
  }
}

export async function turnOn(report: Report) {
  try {
    localStorage.setItem(SETTING, 'on');
  } catch {
    report({ message: 'This browser does not let the site save files.' });
    return;
  }
  stop = new AbortController();
  report({ message: 'Starting.' });
  // Asks the browser not to clear the copy when space runs low. It may say no.
  void navigator.storage?.persist?.().catch(() => false);
  await sync(report);
}

/** Stops this tab's download: the option was turned off here or in another tab. */
export function halt() {
  clearTimeout(retry);
  stop.abort();
}

export async function turnOff() {
  try {
    localStorage.removeItem(SETTING);
  } catch {}
  halt();
  await navigator.locks.request(LOCK, async () => {
    if (isOn()) return; // turned back on while waiting for another tab
    await (await navigator.serviceWorker.getRegistration('/'))?.unregister();
    await caches.delete(CACHE);
  });
}
