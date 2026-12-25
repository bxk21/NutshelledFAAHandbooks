import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { listSite } from './build-offline.mjs';

async function site(t, files) {
  const dist = await mkdtemp(join(tmpdir(), 'offline-'));
  t.after(() => rm(dist, { recursive: true }));
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(dist, path)), { recursive: true });
    await writeFile(join(dist, path), content);
  }
  return dist;
}
const addresses = (files) => files.map(([address]) => address);

test('files are listed by the address the site answers at, without the ones never asked for', async (t) => {
  const list = await listSite(await site(t, {
    'index.html': 'home', '404.html': 'no', 'phak/glossary.html': 'words', 'sw.js': '', 'offline.json': '{}',
    '_astro/a.js': 'a', 'figures/phak/1.webp': 'picture',
    'pagefind/pagefind.js': 'p', 'pagefind/pagefind-worker.js': 'w', 'pagefind/pagefind-entry.json': '{}',
    'pagefind/pagefind-ui.js': 'u', 'pagefind/pagefind-modular-ui.css': 'm', 'pagefind/pagefind-highlight.js': 'h',
  }));
  assert.deepEqual(addresses(list.pages), ['/', '/pagefind/pagefind-entry.json', '/phak/glossary']);
  assert.deepEqual(addresses(list.site), ['/_astro/a.js', '/pagefind/pagefind-worker.js', '/pagefind/pagefind.js']);
  assert.deepEqual(addresses(list.figures), ['/figures/phak/1.webp']);
  assert.equal(list.figures[0][2], 'picture'.length);
});

test('a hash changes with the content and only with it', async (t) => {
  const hash = async (content) => (await listSite(await site(t, { 'index.html': content }))).pages[0][1];
  assert.equal(await hash('one'), await hash('one'));
  assert.notEqual(await hash('one'), await hash('two'));
});
