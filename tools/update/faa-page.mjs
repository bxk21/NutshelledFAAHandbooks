// Reads what the FAA currently publishes for a handbook: its edition and, for
// each chapter and the glossary, the title and the address of today's PDF.
// The handbook page links each part's PDF, or a small page that links it.
import { parseHTML } from 'linkedom';

const SITE = 'https://www.faa.gov';

/** Parts listed on a handbook page, as { kind, chapter?, title, page }. */
export function partsOnPage(html, pageUrl) {
  const { document } = parseHTML(html);
  const base = pageUrl.split('/').pop();
  const parts = [];
  for (const a of document.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href');
    if (!href.includes(`/${base}/`)) continue;
    const text = a.textContent.replace(/\s+/g, ' ').trim();
    const chapter = text.match(/^Chapter (\d+):?\s*(.+)$/i);
    const part = chapter
      ? { kind: 'chapter', chapter: Number(chapter[1]), title: chapter[2] }
      : /^Glossary$/i.test(text) ? { kind: 'glossary', title: 'Glossary' }
        : /^Appendices$/i.test(text) ? { kind: 'appendices', title: 'Appendices' } : null; // one PDF; update.mjs splits it
    if (!part || parts.some((p) => p.kind === part.kind && p.chapter === part.chapter)) continue;
    parts.push({ ...part, page: new URL(href, SITE).href });
  }
  return parts;
}

/** "FAA-H-8083-25C" from the handbook page, or null. */
export function editionOnPage(html) {
  const found = html.match(/FAA-H-\d{4}-\d+[A-Z]?/g) ?? [];
  const counts = Map.groupBy(found, (e) => e);
  return [...counts].sort((a, b) => b[1].length - a[1].length)[0]?.[0] ?? null;
}

/** The one PDF a part's page links, or an error: guessing between two could publish the wrong chapter. */
export function pdfOnPage(html, pageUrl) {
  const { document } = parseHTML(html);
  const urls = new Set([...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).filter((h) => /\.pdf$/i.test(h)).map((h) => new URL(h, SITE).href));
  if (urls.size !== 1) throw new Error(`${pageUrl} links ${urls.size} PDFs, expected 1`);
  return [...urls][0];
}

/** Downloads `url`, trying again when the connection drops or the server is busy: faa.gov does both. */
export async function download(url, { tries = 4, wait = 5000, get = fetch } = {}) {
  for (let n = 1; ; n++) {
    try {
      const res = await get(url, { signal: AbortSignal.timeout(180_000) });
      if (res.ok) return Buffer.from(await res.arrayBuffer());
      const error = new Error(`${url}: HTTP ${res.status}`);
      error.final = res.status < 500 && res.status !== 429;
      throw error;
    } catch (e) {
      if (e.final || n >= tries) throw e;
      await new Promise((done) => setTimeout(done, wait * n));
    }
  }
}

const getText = async (url) => (await download(url)).toString('utf8');

export async function currentHandbook(pageUrl, get = getText) {
  const html = await get(pageUrl);
  const parts = await Promise.all(partsOnPage(html, pageUrl).map(async (p) => ({ ...p, pdf: /\.pdf$/i.test(p.page) ? p.page : pdfOnPage(await get(p.page), p.page) })));
  return { edition: editionOnPage(html), parts };
}

/** The address of the one PDF a page links under exactly this text, where * stands for the letter of an edition, and the edition in its name. */
export function bookOnPage(html, linkText) {
  const { document } = parseHTML(html);
  const wanted = new RegExp(`^${linkText.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[A-Z]?')}$`);
  const hrefs = new Set([...document.querySelectorAll('a[href]')]
    .filter((a) => wanted.test(a.textContent.replace(/\s+/g, ' ').trim()) && /\.pdf$/i.test(a.getAttribute('href')))
    .map((a) => new URL(a.getAttribute('href'), SITE).href));
  if (hrefs.size !== 1) throw new Error(`the page links ${hrefs.size} PDFs as "${linkText}"`);
  const [pdf] = hrefs;
  return { pdf, edition: editionOnPage(pdf) };
}
