// Lists every file of the built site in dist/offline.json, with a hash of its
// content and its size: what src/lib/offline.ts downloads for offline use, and
// how it tells which files have changed since. Runs last in the build.
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

// The browser fetches sw.js itself; the rest is never asked for: Pagefind's own
// search boxes, which this site does not use, the page for wrong addresses and
// the redirects Cloudflare reads.
const SKIP = [/^\/sw\.js$/, /^\/offline\.json$/, /^\/404\.html$/, /^\/_redirects$/, /^\/pagefind\/pagefind-(.*ui|highlight)\./];

/** `{ site, pages, figures }`, each a list of [address, hash, bytes]. */
export async function listSite(dist) {
  const entries = await readdir(dist, { recursive: true, withFileTypes: true });
  const files = entries.filter((e) => e.isFile()).map((e) => `/${relative(dist, join(e.parentPath, e.name)).replace(/\\/g, '/')}`);
  const list = { site: [], pages: [], figures: [] };
  for (const file of files.filter((f) => !SKIP.some((re) => re.test(f))).sort()) {
    const content = await readFile(join(dist, file));
    const hash = createHash('sha256').update(content).digest('hex').slice(0, 12);
    // The search index's entry file names the index files to use, so it changes over with the pages.
    const group = file.startsWith('/figures/') ? 'figures' : /\.html$|\/pagefind-entry\.json$/.test(file) ? 'pages' : 'site';
    list[group].push([file.replace(/(^\/index)?\.html$/, '') || '/', hash, content.length]);
  }
  return list;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dist = process.argv[2] ?? 'dist';
  const list = await listSite(dist);
  await writeFile(join(dist, 'offline.json'), JSON.stringify(list));
  const all = Object.values(list).flat();
  console.log(`offline.json: ${all.length} files, ${Math.round(all.reduce((sum, [, , bytes]) => sum + bytes, 0) / 1e6)} MB`);
}
