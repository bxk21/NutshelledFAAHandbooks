// Build check, run on dist/ after `astro build`:
// 1. No page may repeat a heading. Nutshell finds a section by heading text
//    (case and punctuation ignored), so a repeated heading makes the second
//    section unreachable from a search result or a link.
// 2. Every Nutshell link on every page must open what it promises: a heading
//    link must match a heading exactly, and a figure link must land on the
//    paragraph holding that figure's image, and a table link must reach its table.
// 3. A plain link to a section of this site must name an id that is there, once.
// Exits 1 and lists each problem otherwise.
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseHTML } from 'linkedom';
import { normalize, resolver } from '../src/lib/nutshell-match.mjs';

const HEADINGS = 'h1, h2, h3, h4, h5, h6';

/** Headings in `root` that share normalized text, as [[text, count], ...]. */
export function duplicateHeadings(root) {
  const seen = new Map();
  for (const h of root.querySelectorAll(HEADINGS)) {
    const key = normalize(h.textContent);
    if (!key) continue;
    const entry = seen.get(key) ?? { text: h.textContent.trim(), count: 0 };
    entry.count++;
    seen.set(key, entry);
  }
  return [...seen.values()].filter((e) => e.count > 1).map((e) => [e.text, e.count]);
}

/** Problem description for one Nutshell link, or null when it resolves as intended. */
export function checkLink(targetRoot, hash, resolve = resolver(targetRoot)) {
  if (!hash || hash === '#') return null;
  const found = resolve(hash);
  if (!found) return 'resolves to nothing';
  if (/^#start=figure/i.test(hash)) {
    return found.querySelector('img') ? null : `lands on a paragraph without the figure ("${found.textContent.trim().slice(0, 60)}")`;
  }
  if (/^#start=table/i.test(hash)) {
    let at = found;
    for (let n = Number(hash.match(/&length=(\d+)/)?.[1] ?? 1); n > 1 && at; n--) at = at.nextElementSibling;
    return at?.querySelector('table') ? null : `does not reach the table ("${found.textContent.trim().slice(0, 60)}")`;
  }
  if (!hash.includes('=')) {
    const wanted = normalize(hash.slice(1).split('&')[0]);
    if (!/^H[1-6]$/i.test(found.tagName) || normalize(found.textContent) !== wanted) {
      return `matches "${found.textContent.trim()}" only partly`;
    }
  }
  return null;
}

async function htmlFiles(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await htmlFiles(path)));
    else if (entry.name.endsWith('.html')) out.push(path);
  }
  return out;
}

/** dist/glossary.html is served at /glossary. */
const routeOf = (dist, file) => `/${relative(dist, file).replace(/\\/g, '/').replace(/(index)?\.html$/, '')}`.replace(/\/$/, '') || '/';

export async function checkSite(dist) {
  const pages = new Map();
  for (const file of await htmlFiles(dist)) {
    const { document } = parseHTML(await readFile(file, 'utf8'));
    pages.set(routeOf(dist, file), document);
  }
  const problems = [];
  const resolvers = new Map(); // one per page, for the thousands of links into the glossaries
  const resolverFor = (root) => resolvers.get(root) ?? resolvers.set(root, resolver(root)).get(root);
  const ids = new Map();
  const idsOf = (route) => ids.get(route) ?? ids.set(route, new Set([...(pages.get(route)?.querySelectorAll('[id]') ?? [])].map((el) => el.id))).get(route);
  for (const [route, document] of pages) {
    const content = document.querySelector('#content');
    if (!content) continue;
    for (const [text, count] of duplicateHeadings(document.body)) {
      problems.push(`${route}: heading "${text}" appears ${count} times`);
    }
    const all = [...content.querySelectorAll('[id]')].map((el) => el.id);
    for (const id of new Set(all.filter((id, i) => all.indexOf(id) !== i))) problems.push(`${route}: id "${id}" appears more than once`);
    for (const a of content.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href');
      const [path, hash = ''] = href.split('#');
      if (/^[a-z]+:/i.test(path)) continue;
      if (!a.textContent.trim().startsWith(':')) {
        if (hash && !idsOf(path === '' ? route : path).has(decodeURIComponent(hash))) problems.push(`${route}: "${a.textContent.trim()}" (${href}) names no id`);
        continue;
      }
      // A link to this page is resolved against the cached #content; any
      // other page is fetched and searched whole.
      const target = path === '' || path === route ? content : pages.get(path)?.body;
      if (!target) {
        problems.push(`${route}: "${a.textContent.trim()}" links to missing page ${path}`);
        continue;
      }
      const problem = checkLink(target, `#${decodeURI(hash)}`, resolverFor(target));
      if (problem) problems.push(`${route}: "${a.textContent.trim()}" (${href}) ${problem}`);
    }
  }
  return { pages: pages.size, problems };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dist = process.argv[2] ?? 'dist';
  const { pages, problems } = await checkSite(dist);
  if (problems.length) {
    console.error(`check-headings: ${problems.length} problem(s) in ${dist}:`);
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log(`check-headings: ${pages} pages, no repeated headings, every Nutshell link resolves.`);
}
