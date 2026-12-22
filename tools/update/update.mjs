// Brings the site up to date with whatever the FAA publishes today.
//
//   npm run update              check, download, reconvert, verify, keep what passes
//   npm run update -- --check   only say what changed on faa.gov; writes nothing
//   npm run update -- --accept  record the current conversions as the accepted ones
//
// For each handbook in sources/handbooks.json it reads the FAA's page, finds
// parts whose PDF is new or different, and converts them. A converted part is
// kept when tools/convert/quality.mjs finds nothing newly lost; otherwise that
// part goes back to the version already on the site, and the report says why.
// The report is written to tools/update/report.md. Exit 0: all is well (the
// report says whether anything changed). Exit 3: something needs a person.
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import { regressions } from '../convert/quality.mjs';
import { currentHandbook, download } from './faa-page.mjs';
import { planChanges } from './plan.mjs';

const root = new URL('../..', import.meta.url).pathname;
const run = promisify(execFile);
const HANDBOOKS = join(root, 'sources/handbooks.json');
const BASELINE = join(root, 'sources/conversion-baseline.json');
const checkOnly = process.argv.includes('--check');
const json = async (file) => JSON.parse(await readFile(file, 'utf8'));
const save = (file, data) => writeFile(file, `${JSON.stringify(data, null, 2)}\n`);
const measures = (id, slug) => json(join(root, 'tools/convert/out', id, `${slug}.measures.json`));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

const handbooks = await json(HANDBOOKS);
const baseline = await json(BASELINE).catch(() => ({}));

if (process.argv.includes('--accept')) {
  for (const [id, book] of Object.entries(handbooks)) {
    for (const p of book.parts) (baseline[id] ??= {})[p.slug] = await measures(id, p.slug);
  }
  await save(BASELINE, baseline);
  console.log(`accepted the current conversions in ${BASELINE}`);
  process.exit(0);
}

/** Puts a part's files back as committed; a part that was never committed is removed. */
function restore(id, slug) {
  for (const path of [`src/content/handbooks/${id}/${slug}.md`, `public/figures/${id}/${slug}`]) {
    execFileSync('git', ['clean', '-fdq', '--', path], { cwd: root });
    const known = execFileSync('git', ['ls-files', '--', path], { cwd: root, encoding: 'utf8' }).trim();
    if (known) execFileSync('git', ['checkout', '-q', 'HEAD', '--', path], { cwd: root });
  }
}

if (!checkOnly && execFileSync('git', ['status', '--porcelain', '--', 'sources', 'src/content', 'public/figures'], { cwd: root, encoding: 'utf8' }).trim()) {
  // restore() goes back to the last commit, which would lose this work.
  console.error('Commit or undo the changes under sources/, src/content/ and public/figures/ first.');
  process.exit(2);
}

const updated = [];
const attention = [];
for (const [id, book] of Object.entries(handbooks)) {
  let live;
  try {
    live = await currentHandbook(book.page);
  } catch (e) {
    attention.push(`${book.shortTitle}: could not read the FAA's page (${e.message}). Its layout or address may have changed; see tools/update/faa-page.mjs.`);
    continue;
  }
  const { candidates, problems } = planChanges(book, live);
  attention.push(...problems.map((p) => `${book.shortTitle}: ${p}`));
  if (live.edition && live.edition !== book.edition) console.log(`${id}: edition ${book.edition} → ${live.edition}`);

  await mkdir(join(root, 'sources/pdf'), { recursive: true });
  const publishedEdition = book.edition;
  let kept = 0;
  let refused = 0;
  for (const c of candidates) {
    // The FAA replaces files in place too, so an unchanged address still needs its bytes compared.
    let bytes;
    try {
      bytes = await download(c.pdf);
    } catch (e) {
      attention.push(`${book.shortTitle} ${c.slug}: could not download ${c.pdf} (${e.message}).`);
      refused++;
      continue;
    }
    const sha = sha256(bytes);
    const old = book.parts.find((p) => p.slug === c.slug);
    if (old?.sha256 === sha) { // same document, perhaps at a new address
      if (!checkOnly) old.pdf = c.pdf;
      continue;
    }
    const what = `${book.shortTitle} ${c.slug} (${old ? 'revised' : 'new part'})`;
    if (checkOnly) { updated.push(`${what}: changed on faa.gov`); continue; }

    await writeFile(join(root, 'sources/pdf', basename(new URL(c.pdf).pathname)), bytes);
    const part = { slug: c.slug, kind: c.kind, ...(c.chapter && { chapter: c.chapter }), title: c.title, pdf: c.pdf, sha256: sha, retrieved: new Date().toISOString().slice(0, 10) };
    // The converter reads handbooks.json, so the new entry goes in before it runs.
    const before = structuredClone(book.parts);
    const edition = book.edition;
    if (old) book.parts[book.parts.indexOf(old)] = part;
    else book.parts.push(part);
    book.parts.sort((a, b) => (a.chapter ?? 99) - (b.chapter ?? 99));
    book.edition = live.edition ?? edition;
    await save(HANDBOOKS, handbooks);

    let problemsFound;
    try {
      await run(process.execPath, [join(root, 'tools/convert/convert.mjs'), id, c.slug], { cwd: root });
      problemsFound = regressions(await measures(id, c.slug), baseline[id]?.[c.slug]);
    } catch (e) {
      problemsFound = [(e.stderr ?? e.message).split('\n').find((l) => /^\w*Error: /.test(l)) ?? e.message];
    }
    if (problemsFound.length) {
      attention.push(`${what}: the old version stays on the site. ${problemsFound.join('; ')}.`);
      book.parts = before;
      book.edition = edition;
      await save(HANDBOOKS, handbooks);
      restore(id, c.slug);
      refused++;
    } else {
      (baseline[id] ??= {})[c.slug] = await measures(id, c.slug);
      updated.push(what);
      kept++;
    }
  }
  // A handbook half in one edition and half in another must say so.
  if (kept && refused && live.edition !== publishedEdition) attention.push(`${book.shortTitle}: some parts are now from ${live.edition} and some are not.`);
  if (!checkOnly && live.edition && !refused) book.edition = live.edition;
}

if (!checkOnly) {
  await save(HANDBOOKS, handbooks);
  await save(BASELINE, baseline);
}
const report = [
  updated.length ? `Updated from faa.gov:\n${updated.map((u) => `- ${u}`).join('\n')}` : 'Nothing changed on faa.gov.',
  attention.length ? `Needs a person:\n${attention.map((a) => `- ${a}`).join('\n')}\n\nHow to fix a conversion: docs/conversion.md.` : '',
].filter(Boolean).join('\n\n');
await writeFile(join(root, 'tools/update/report.md'), `${report}\n`);
console.log(report);
process.exit(attention.length ? 3 : 0);
