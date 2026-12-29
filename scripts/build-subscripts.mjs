// Lists the symbols each section writes with a subscript in dist/subscripts.json.
// The search index holds plain text, so that "VX" finds V<sub>X</sub>; the
// results use this list to show the subscript again. Beside it goes
// dist/other-names.json, the names in the glossary's list that open an entry
// headed otherwise ("standard day"), so that a search for one puts that entry first.
// Runs after `astro build`.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseHTML } from 'linkedom';
import { normalize } from '../src/lib/nutshell-match.mjs';
import { symbolsIn } from '../src/lib/subscript.mjs';

/** One page's symbols by address: { '/glossary#vx': ['V_X'] }. */
export function symbolsOf(html, route) {
  const { document } = parseHTML(html);
  const sections = new Map([[route, '']]);
  let at = route;
  for (const node of document.querySelector('article[data-pagefind-body]')?.children ?? []) {
    if (node.classList.contains('see')) continue; // belongs to no entry
    if (/^H[2-6]$/.test(node.tagName) && node.id) at = `${route}#${node.id}`;
    sections.set(at, `${sections.get(at) ?? ''} ${node.outerHTML}`);
  }
  return Object.fromEntries([...sections].map(([address, section]) => [address, symbolsIn(section)]).filter(([, symbols]) => symbols.length));
}

/** The other names of the entries on a page, by address: { '/glossary#standard-atmosphere': ['Standard day'] }. */
export function otherNamesOf(html, route) {
  const { document } = parseHTML(html);
  const ids = new Map([...document.querySelectorAll('h3[id]')].map((h) => [normalize(h.textContent), h.id]));
  const names = {};
  for (const line of document.querySelectorAll('.see')) {
    const id = ids.get(normalize(line.querySelector('a.xref').getAttribute('href')));
    (names[`${route}#${id}`] ??= []).push(line.querySelector('h3').textContent);
  }
  return names;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dist = process.argv[2] ?? 'dist';
  const pages = (await readdir(dist, { recursive: true })).filter((f) => f.endsWith('.html')).sort();
  const all = {};
  const names = {};
  for (const file of pages) {
    const html = await readFile(join(dist, file), 'utf8');
    const route = `/${file.replace(/\\/g, '/').replace(/\.html$/, '')}`;
    Object.assign(all, symbolsOf(html, route));
    Object.assign(names, otherNamesOf(html, route));
  }
  await writeFile(join(dist, 'other-names.json'), JSON.stringify(names));
  await writeFile(join(dist, 'subscripts.json'), JSON.stringify(all));
  console.log(`subscripts.json: symbols in ${Object.keys(all).length} sections; other-names.json: other names of ${Object.keys(names).length}`);
}
