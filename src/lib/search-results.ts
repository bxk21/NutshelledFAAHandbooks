// Renders search hits into #search-results, a plain element outside Preact.
// Nutshell rewrites the links it converts and inserts bubbles beside them, so
// it must never touch DOM that Preact also diffs; Preact owns only the form.
//
// Re-rendering on every keystroke follows three rules (see docs/risks.md):
// 1. Never call Nutshell.start() again: it would re-cache this page's HTML as
//    the results list (breaking links back into the chapter), reset the count
//    of open bubbles, and add another copy of Nutshell's stylesheet.
// 2. Keep each hit's element while it is still in the results, so a bubble the
//    reader opened stays open as they keep typing. Only new elements are
//    passed to Nutshell.convertLinksToExpandables().
// 3. Close a hit's open bubbles before removing it, or Nutshell's count of
//    open bubbles stays high and "close all" shows with nothing open.
import { normalize, sectionHash } from './nutshell-match.mjs';
import type { PagefindResultData, PagefindSubResult } from './pagefind';
import { NUMBER_RE } from './parts.mjs';
import { withSubscripts } from './subscript.mjs';

export interface Hit {
  key: string;
  title: string;
  /** Page URL plus a Nutshell heading hash: opens the section in place. */
  nutshellHref: string;
  /** Plain URL of the heading in its chapter. */
  pageHref: string;
  source: string;
  excerpt: string;
  /** What this section writes with a subscript, as V_X: Pagefind keeps plain text. */
  symbols?: string[];
}

/** Pagefind indexes dist/glossary.html; the site serves /glossary. */
const cleanUrl = (url: string) => url.replace(/\.html(?=#|$)/, '');

const score = (sub: PagefindSubResult) => (sub.weighted_locations ?? []).reduce((sum, l) => sum + l.balanced_score, 0);

/**
 * How well a section names the search: 2 for "Ground effects" and "ground effect", or for one of the
 * section's other names; 1 for "CLR (clear icing)" and "clear icing".
 */
function naming(title: string, term: string, others: string[] = []) {
  const plain = (t: string) => normalize(t).replace(/s$/, '');
  title = title.replace(NUMBER_RE, ''); // "24.3.1 ASOS"
  const [, before, inside] = title.match(/^(.*?)\s*\(([^)]*)\)$/) ?? ['', title, ''];
  const names = (t: string) => Boolean(t) && plain(t) === plain(term);
  return names(title) || names(before) || others.some(names) ? 2 : names(inside) ? 1 : 0;
}

/** /subscripts.json, written by scripts/build-subscripts.mjs: the symbols of each section, by its address. */
export type Symbols = Record<string, string[]>;
/** /other-names.json, written by the same script: the names a glossary entry is also listed under, by its address. */
export type OtherNames = Record<string, string[]>;

/** Whether `page` holds an entry that is also listed under exactly this name. */
export const holdsOtherName = (page: PagefindResultData, term: string, otherNames: OtherNames) =>
  Object.entries(otherNames).some(([address, names]) => address.startsWith(`${cleanUrl(page.url).split('#')[0]}#`) && names.some((n) => normalize(n) === normalize(term)));

/**
 * Sections named after the search come first. Otherwise pages keep Pagefind's
 * order; within a page, Pagefind lists sections in page order, so rank them.
 */
export function hitsFrom(pages: PagefindResultData[], term: string, symbols: Symbols = {}, otherNames: OtherNames = {}, perPage = 3): Hit[] {
  const named = (title: string, url: string) => naming(title, term, otherNames[cleanUrl(url)]);
  const hits: Hit[] = [];
  for (const page of pages) {
    const pageUrl = cleanUrl(page.url).split('#')[0];
    const pageTitle = page.meta.title ?? pageUrl;
    const subs = page.sub_results.length ? page.sub_results.toSorted((a, b) => named(b.title, b.url) - named(a.title, a.url) || score(b) - score(a)) : [{ title: pageTitle, url: page.url, excerpt: page.excerpt }];
    for (const sub of subs.slice(0, perPage)) {
      hits.push({
        key: cleanUrl(sub.url),
        title: sub.title,
        nutshellHref: `${pageUrl}${sectionHash(sub.title)}`,
        pageHref: cleanUrl(sub.url),
        source: sub.title === pageTitle ? pageTitle : `${pageTitle} › ${sub.title}`,
        excerpt: sub.excerpt,
        symbols: symbols[cleanUrl(sub.url)],
      });
    }
  }
  return hits.sort((a, b) => named(b.title, b.pageHref) - named(a.title, a.pageHref));
}

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

interface HitParts {
  source: HTMLElement;
  excerpt: HTMLElement;
}
const partsOf = new WeakMap<HTMLElement, HitParts>();

function createHit(hit: Hit): HTMLElement {
  const el = document.createElement('article');
  el.className = 'result result-hit';
  el.dataset.key = hit.key;
  const source = document.createElement('p');
  source.className = 'result-source';
  const title = document.createElement('p');
  const link = document.createElement('a');
  link.href = hit.nutshellHref;
  link.innerHTML = `:${withSubscripts(escapeHtml(hit.title), hit.symbols)}`;
  title.append(link);
  const excerpt = document.createElement('p');
  excerpt.className = 'excerpt';
  const open = document.createElement('a');
  open.className = 'open-in-chapter';
  open.href = hit.pageHref;
  open.textContent = 'Open in chapter →';
  el.append(source, title, excerpt, open);
  partsOf.set(el, { source, excerpt });
  return el;
}

function fillHit(el: HTMLElement, hit: Hit) {
  const parts = partsOf.get(el);
  if (!parts) return;
  parts.source.innerHTML = withSubscripts(escapeHtml(hit.source), hit.symbols);
  // Pagefind builds excerpts from indexed text, escaped, with <mark> around matches.
  parts.excerpt.innerHTML = withSubscripts(hit.excerpt, hit.symbols);
}

export function closeBubblesIn(el: Element) {
  for (const ex of el.querySelectorAll<NutshellExpandable>('.nutshell-expandable')) {
    if (ex.isOpen && !ex.parentElement?.closest('.nutshell-bubble')) ex.close();
  }
}

export function renderHits(container: HTMLElement, list: HTMLElement, hits: Hit[]) {
  const existing = new Map<string, HTMLElement>();
  for (const el of list.querySelectorAll<HTMLElement>(':scope > .result-hit')) existing.set(el.dataset.key ?? '', el);

  const wanted = new Set(hits.map((h) => h.key));
  for (const [key, el] of existing) {
    if (!wanted.has(key)) {
      closeBubblesIn(el);
      el.remove();
      existing.delete(key);
    }
  }

  let previous: Element | null = null;
  for (const hit of hits) {
    let el = existing.get(hit.key);
    const isNew = !el;
    el ??= createHit(hit);
    fillHit(el, hit);
    const expected: Element | null = previous ? previous.nextElementSibling : list.firstElementChild;
    if (expected !== el) list.insertBefore(el, expected);
    if (isNew) Nutshell.convertLinksToExpandables(el);
    previous = el;
  }
  container.hidden = false;
}
