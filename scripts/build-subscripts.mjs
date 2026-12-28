// Lists the symbols each section writes with a subscript in dist/subscripts.json.
// The search index holds plain text, so that "VX" finds V<sub>X</sub>; the
// results use this list to show the subscript again. Runs after `astro build`.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseHTML } from 'linkedom';
import { symbolsIn } from '../src/lib/subscript.mjs';

/** One page's symbols by address: { '/glossary#vx': ['V_X'] }. */
export function symbolsOf(html, route) {
  const { document } = parseHTML(html);
  const sections = new Map([[route, '']]);
  let at = route;
  for (const node of document.querySelector('article[data-pagefind-body]')?.children ?? []) {
    if (/^H[2-6]$/.test(node.tagName) && node.id) at = `${route}#${node.id}`;
    sections.set(at, `${sections.get(at) ?? ''} ${node.outerHTML}`);
  }
  return Object.fromEntries([...sections].map(([address, section]) => [address, symbolsIn(section)]).filter(([, symbols]) => symbols.length));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dist = process.argv[2] ?? 'dist';
  const pages = (await readdir(dist, { recursive: true })).filter((f) => f.endsWith('.html')).sort();
  const all = {};
  for (const file of pages) Object.assign(all, symbolsOf(await readFile(join(dist, file), 'utf8'), `/${file.replace(/\\/g, '/').replace(/\.html$/, '')}`));
  await writeFile(join(dist, 'subscripts.json'), JSON.stringify(all));
  console.log(`subscripts.json: symbols in ${Object.keys(all).length} sections`);
}
