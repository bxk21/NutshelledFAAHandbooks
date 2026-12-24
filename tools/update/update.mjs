// Brings the site up to date with whatever the FAA publishes today.
//
//   npm run update              check, download, reconvert, verify, keep what passes
//   npm run update -- --check   only say what changed on faa.gov; writes nothing
//   npm run update -- --accept  record the conversions made here as the accepted ones;
//                               add names to accept only those: ifh, or ifh/10-ifr-flight
//
// For each handbook in sources/handbooks.json it reads the FAA's page, finds
// parts whose PDF is new or different, and converts them. A converted part is
// kept when tools/convert/quality.mjs finds nothing newly lost and the site
// passes its tests and builds with it; otherwise that part goes back to the
// version already on the site, and the report says why.
// The report is written to tools/update/report.md. Exit 0: all is well (the
// report says whether anything changed). Exit 3: something needs a person.
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import { regressions } from '../convert/quality.mjs';
import { bookOnPage, currentHandbook, download as fetchFile } from './faa-page.mjs';
import { firstProblem, keepPassing, toAccept, withParts } from './keep.mjs';
import { planChanges } from './plan.mjs';
import { splitBook } from './split-book.mjs';

const root = new URL('../..', import.meta.url).pathname;
const run = promisify(execFile);
const HANDBOOKS = join(root, 'sources/handbooks.json');
const BASELINE = join(root, 'sources/conversion-baseline.json');
const checkOnly = process.argv.includes('--check');
const json = async (file) => JSON.parse(await readFile(file, 'utf8'));
const save = (file, data) => writeFile(file, `${JSON.stringify(data, null, 2)}\n`);
const measures = (id, slug) => json(join(root, 'tools/convert/out', id, `${slug}.measures.json`));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

const PDFS = join(root, 'sources/pdf');
// The chapters of a one-PDF handbook share a file, which is downloaded once.
const downloads = new Map();
const download = (url) => downloads.get(url) ?? downloads.set(url, fetchFile(url)).get(url);

/** What the FAA publishes for a handbook today, and what in it needs a person. `onePdf`: the text of the link to a book that is a single PDF. */
async function published(book) {
  const problems = [];
  if (!book.onePdf) {
    const { edition, parts } = await currentHandbook(book.page);
    return { edition, parts: (await Promise.all(parts.map((p) => (p.kind === 'appendices' ? piecesOf(p.pdf, book.parts.filter((o) => o.kind === 'appendix'), problems) : [p])))).flat(), problems };
  }
  const { pdf, edition } = bookOnPage((await fetchFile(book.page)).toString('utf8'), book.onePdf);
  return { edition, parts: await piecesOf(pdf, book.parts, problems), problems };
}

/** The parts inside one PDF. `known`: the ones the site has from it. Pages that fit in none are added to `problems`. */
async function piecesOf(pdf, known, problems) {
  const bytes = await download(pdf);
  // Unchanged, so its parts are where they were.
  if (known.length && known.every((p) => p.sha256 === sha256(bytes))) return known.map((p) => ({ ...p, pdf }));
  await mkdir(PDFS, { recursive: true });
  const file = join(PDFS, basename(new URL(pdf).pathname));
  await writeFile(file, bytes);
  const book = await splitBook(file);
  problems.push(...book.problems);
  return book.parts.map((p) => ({ ...p, pdf }));
}

const handbooks = await json(HANDBOOKS);
const baseline = await json(BASELINE).catch(() => ({}));

if (process.argv.includes('--accept')) {
  const modified = (file) => stat(join(root, file)).then((s) => s.mtimeMs, () => 0);
  const parts = await Promise.all(Object.entries(handbooks).flatMap(([id, book]) => book.parts.map(async ({ slug }) => ({
    id, slug, measured: await modified(`tools/convert/out/${id}/${slug}.measures.json`), written: await modified(`src/content/handbooks/${id}/${slug}.md`),
  }))));
  const accepted = toAccept(parts, process.argv.slice(process.argv.indexOf('--accept') + 1));
  for (const { id, slug } of accepted) (baseline[id] ??= {})[slug] = await measures(id, slug);
  await save(BASELINE, baseline);
  console.log(`accepted ${accepted.length} of ${parts.length} parts${accepted.length < parts.length ? '; the others were not converted here' : ''}`);
  process.exit(0);
}

const filesOf = (id, slug) => [`src/content/handbooks/${id}/${slug}.md`, `public/figures/${id}/${slug}`];

/** Puts a part's files back as committed; a part that was never committed is removed. */
function restore(id, slug) {
  for (const path of filesOf(id, slug)) {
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

// New conversions wait here while different sets of them are tried on the site.
const NEW = join(root, 'tools/update/new');
async function setAside(id, slug) {
  for (const path of filesOf(id, slug)) if (existsSync(join(root, path))) await cp(join(root, path), join(NEW, path), { recursive: true });
}

/** Puts `some` of the `converted` parts on the site, and the committed version of the rest. */
async function place(some) {
  for (const { id, slug } of converted) {
    restore(id, slug);
    if (!some.some((p) => p.id === id && p.slug === slug)) continue;
    for (const path of filesOf(id, slug)) {
      await rm(join(root, path), { recursive: true, force: true });
      if (existsSync(join(NEW, path))) await cp(join(NEW, path), join(root, path), { recursive: true });
    }
  }
  await save(HANDBOOKS, withParts(handbooks, some));
}

/** Runs the tests and a build. Null, or the first line that says what is wrong. */
async function siteProblem() {
  for (const args of [['test'], ['run', 'build']]) {
    try {
      await run('npm', args, { cwd: root, maxBuffer: 1 << 28 });
    } catch (e) {
      return `npm ${args.join(' ')}: ${firstProblem(`${e.stderr}\n${e.stdout}`) ?? e.message}`;
    }
  }
  return null;
}

await rm(NEW, { recursive: true, force: true });

const converted = []; // [{ id, slug, what, part, edition, measures }]
const updated = [];
const attention = [];
const editions = {}; // handbook → the edition on faa.gov
const refused = {}; // handbook → how many of its new parts stay off the site
for (const [id, book] of Object.entries(handbooks)) {
  let live;
  try {
    live = await published(book);
  } catch (e) {
    attention.push(`${book.shortTitle}: could not read the FAA's page (${e.message}). Its layout or address may have changed; see tools/update/faa-page.mjs.`);
    continue;
  }
  const { candidates, problems } = planChanges(book, live);
  attention.push(...[...live.problems, ...problems].map((p) => `${book.shortTitle}: ${p}`));
  if (live.edition && live.edition !== book.edition) console.log(`${id}: edition ${book.edition} → ${live.edition}`);

  editions[id] = live.edition;
  await mkdir(PDFS, { recursive: true });
  refused[id] = 0;
  for (const c of candidates) {
    // The FAA replaces files in place too, so an unchanged address still needs its bytes compared.
    let bytes;
    try {
      bytes = await download(c.pdf);
    } catch (e) {
      attention.push(`${book.shortTitle} ${c.slug}: could not download ${c.pdf} (${e.message}).`);
      refused[id]++;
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

    await writeFile(join(PDFS, basename(new URL(c.pdf).pathname)), bytes);
    const part = { slug: c.slug, kind: c.kind, ...(c.chapter && { chapter: c.chapter }), ...(c.section && { section: c.section }), ...(c.appendix && { appendix: c.appendix }), title: c.title, pdf: c.pdf, ...(c.pages && { pages: c.pages }), sha256: sha, retrieved: new Date().toISOString().slice(0, 10) };
    // The converter reads handbooks.json, so the new entry goes in before it runs.
    const entry = { id, slug: c.slug, what, part, edition: live.edition };
    await save(HANDBOOKS, withParts(handbooks, [entry]));

    let problemsFound;
    try {
      await run(process.execPath, [join(root, 'tools/convert/convert.mjs'), id, c.slug], { cwd: root });
      entry.measures = await measures(id, c.slug);
      problemsFound = regressions(entry.measures, baseline[id]?.[c.slug]);
    } catch (e) {
      problemsFound = [(e.stderr ?? e.message).split('\n').find((l) => /^\w*Error: /.test(l)) ?? e.message];
    }
    if (problemsFound.length) {
      attention.push(`${what}: the old version stays on the site. ${problemsFound.join('; ')}.`);
      refused[id]++;
    } else {
      await setAside(id, c.slug);
      converted.push(entry);
    }
    restore(id, c.slug);
  }
}

if (!checkOnly) {
  const why = new Map(); // the check a part failed when it was the only one added
  let kept = [];
  if (converted.length) {
    await place([]);
    const before = await siteProblem();
    if (before) attention.push(`Nothing was updated: the site already fails without the new parts. ${before}`);
    else {
      kept = await keepPassing(converted, async (some) => {
        await place(some);
        const problem = await siteProblem();
        if (problem) why.set(some.at(-1), problem);
        return !problem;
      });
    }
    for (const p of converted.filter((p) => !kept.includes(p))) {
      if (!before) attention.push(`${p.what}: converted, but the site fails with it, so the old version stays. ${why.get(p) ?? ''}`);
      refused[p.id]++;
    }
    await place(kept);
    await rm(NEW, { recursive: true, force: true });
  }
  for (const p of kept) {
    (baseline[p.id] ??= {})[p.slug] = p.measures;
    updated.push(p.what);
  }
  const books = withParts(handbooks, kept);
  for (const [id, book] of Object.entries(books)) {
    // A handbook half in one edition and half in another must say so.
    if (kept.some((p) => p.id === id) && refused[id] && book.edition !== handbooks[id].edition) attention.push(`${book.shortTitle}: some parts are now from ${book.edition} and some are not.`);
    if (editions[id] && !refused[id]) book.edition = editions[id];
  }
  await save(HANDBOOKS, books);
  await save(BASELINE, baseline);
}
const report = [
  updated.length ? `Updated from faa.gov:\n${updated.map((u) => `- ${u}`).join('\n')}` : attention.length ? 'Nothing was updated.' : 'Nothing changed on faa.gov.',
  attention.length ? `Needs a person:\n${attention.map((a) => `- ${a}`).join('\n')}\n\nHow to fix a conversion: docs/conversion.md.` : '',
].filter(Boolean).join('\n\n');
await writeFile(join(root, 'tools/update/report.md'), `${report}\n`);
console.log(report);
process.exit(attention.length ? 3 : 0);
