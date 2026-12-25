// Answers from the copy saved by src/lib/offline.ts, and from the network for
// anything not in it. Only registered while "Save everything for offline use"
// is on. See docs/offline.md.
const MISSING = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark">
<title>Not saved</title><body style="font: 1.1rem/1.6 system-ui, sans-serif; max-width: 40rem; margin: 2rem auto; padding: 0 1rem">
<p>There is no connection, and this page is not in the copy saved on this device.</p><p><a href="/">All chapters</a></p>`;

addEventListener('install', () => skipWaiting());
addEventListener('activate', (event) => event.waitUntil(clients.claim()));

addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== location.origin || request.headers.has('Offline-Save')) return;
  event.respondWith(answer(request, origin + pathname));
});

async function answer(request, address) {
  // By address alone: Pagefind adds the time to some of its requests.
  const saved = await caches.match(address, { ignoreVary: true });
  if (saved) return saved;
  try {
    return await fetch(request);
  } catch (error) {
    if (request.mode !== 'navigate') throw error;
    return new Response(MISSING, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
}
