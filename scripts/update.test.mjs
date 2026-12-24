import assert from 'node:assert/strict';
import { test } from 'node:test';
import { regressions } from '../tools/convert/quality.mjs';
import { bookOnPage, currentHandbook, download, editionOnPage, partsOnPage, pdfOnPage } from '../tools/update/faa-page.mjs';
import { firstProblem, keepPassing, toAccept, withParts } from '../tools/update/keep.mjs';
import { planChanges } from '../tools/update/plan.mjs';
import { partsFrom } from '../tools/update/split-book.mjs';

const PAGE = 'https://www.faa.gov/handbooks/phak';

test('reads the parts, the edition and the PDF off the FAA’s pages', () => {
  const html = '<h1>FAA-H-8083-25D</h1><a href="/handbooks/phak/ch-1">Chapter 1: Introduction To Flying</a><a href="/handbooks/phak/gl">Glossary</a><a href="/handbooks/phak/app">Appendices</a><a href="/other">Chapter 9: Not This Book</a>';
  assert.deepEqual(partsOnPage(html, PAGE).map((p) => [p.kind, p.chapter, p.title]), [['chapter', 1, 'Introduction To Flying'], ['glossary', undefined, 'Glossary'], ['appendices', undefined, 'Appendices']]);
  assert.equal(editionOnPage(html), 'FAA-H-8083-25D');
  assert.equal(pdfOnPage('<a href="/f/ch1.pdf">x</a>', PAGE), 'https://www.faa.gov/f/ch1.pdf');
  assert.throws(() => pdfOnPage('<a href="/a.pdf"></a><a href="/b.pdf"></a>', PAGE), /links 2 PDFs/);
});

test('a part linked as a PDF is used as it is; any other part is opened to find its PDF', async () => {
  const pages = {
    [PAGE]: '<a href="/handbooks/phak/03_ch2.pdf">Chapter 2: Direct</a><a href="/handbooks/phak/ch-3">Chapter 3: Paged</a>',
    [`${PAGE}/ch-3`]: '<a href="/f/ch3.pdf">PDF</a>',
  };
  const { parts } = await currentHandbook(PAGE, async (url) => pages[url]);
  assert.deepEqual(parts.map((p) => p.pdf), ['https://www.faa.gov/handbooks/phak/03_ch2.pdf', 'https://www.faa.gov/f/ch3.pdf']);
});

test('a retitled chapter keeps its address, a new one gets its own, a missing one is reported and kept', () => {
  const book = { parts: [{ slug: '01-intro', kind: 'chapter', chapter: 1, title: 'Intro' }, { slug: '02-old', kind: 'chapter', chapter: 2, title: 'Old' }] };
  const live = { edition: 'X', parts: [{ kind: 'chapter', chapter: 1, title: 'Introduction', pdf: 'a' }, { kind: 'chapter', chapter: 3, title: 'Pilot’s New Things', pdf: 'b' }] };
  const { candidates, problems } = planChanges(book, live);
  assert.deepEqual(candidates.map((c) => c.slug), ['01-intro', '03-pilots-new-things']);
  assert.deepEqual(problems, ['Chapter 2: Old is no longer listed on the FAA\'s page; it is still on the site.']);
});

const good = { words: 1000, headings: 10, figures: 5, captionsWithoutArt: [], emptyCaptions: [], figureNumberGaps: [], leftoverRuns: 1, unknownFonts: [], garbledFormulas: [], tableRows: [] };

test('a conversion passes when it loses nothing new', () => {
  assert.deepEqual(regressions({ ...good, words: 900 }, good), []);
  assert.deepEqual(regressions({ ...good, unknownFonts: ['Odd'] }, { ...good, unknownFonts: ['Odd'] }), []);
});

test('a conversion is refused when a figure, text or symbol goes missing', () => {
  assert.equal(regressions({ ...good, captionsWithoutArt: ['5-1'] }, good).length, 1);
  assert.equal(regressions({ ...good, emptyCaptions: ['8-3'] }, good).length, 1);
  assert.equal(regressions({ ...good, slivers: ['10-1'] }, good).length, 1);
  assert.equal(regressions({ ...good, lostNotes: ['3'] }, good).length, 1);
  assert.equal(regressions({ ...good, figureNumberGaps: ['3-4'] }, good).length, 1);
  assert.equal(regressions({ ...good, tableRows: ['Gas 21 percent'] }, good).length, 1);
  assert.equal(regressions({ ...good, words: 500 }, good).length, 1);
  assert.equal(regressions({ ...good, leftoverRuns: 30 }, good).length, 1);
  assert.equal(regressions({ ...good, garbledFormulas: ['x = = 2'] }, good).length, 1);
  assert.equal(regressions({ ...good, words: 0 }, undefined).length, 1);
});

test('a dropped connection is retried; a missing file is not', async () => {
  let calls = 0;
  const flaky = async () => { if (++calls < 3) throw new TypeError('terminated'); return new Response('ok'); };
  assert.equal((await download('u', { wait: 0, get: flaky })).toString(), 'ok');
  calls = 0;
  await assert.rejects(download('u', { wait: 0, get: async () => { calls++; return new Response('', { status: 404 }); } }), /HTTP 404/);
  assert.equal(calls, 1);
});

test('letters that did not reach the page, or words left out of it, refuse a conversion', () => {
  assert.equal(regressions({ ...good, lettersLost: 40 }, good).length, 1);
  assert.equal(regressions({ ...good, leftoverWords: ['Slotted'] }, good).length, 1);
  assert.deepEqual(regressions({ ...good, lettersLost: 40, leftoverWords: ['Slotted'] }, { ...good, lettersLost: 40, leftoverWords: ['Slotted'] }), []);
});

test('a one-PDF handbook divides at its chapter openings, and a divided chapter keeps its sections apart', () => {
  const labels = ['i', '1-1', '1-2', '2-1', '2-2', '2-3', '2-4', 'A-1', 'G-1', 'G-2'];
  const parts = partsFrom([
    { page: 2, chapter: 1, title: 'Airspace' },
    { page: 4, chapter: 2, section: 'I', title: 'Maneuvers', subtitle: 'Analog' },
    { page: 6, chapter: 2, section: 'II', title: 'Maneuvers', subtitle: 'Electronic' },
    { page: 9 },
  ], labels);
  assert.deepEqual(parts.map((p) => [p.title, p.section, p.pages]), [
    ['Airspace', undefined, [2, 3]],
    ['Maneuvers, Section I: Analog', 1, [4, 5]],
    ['Maneuvers, Section II: Electronic', 2, [6, 7]],
    ['Glossary', undefined, [9, 10]],
  ]);
  const book = { parts: [{ slug: '02-one', kind: 'chapter', chapter: 2, section: 1, title: 'I' }, { slug: '02-two', kind: 'chapter', chapter: 2, section: 2, title: 'II' }] };
  assert.deepEqual(planChanges(book, { edition: 'X', parts: parts.slice(1, 3) }).candidates.map((c) => [c.slug, c.pages]), [['02-one', [4, 5]], ['02-two', [6, 7]]]);
});

test('appendices are split by their letters, and matched by them with the ones on the site', () => {
  // The PDF holds the appendices alone, or they stand between the last chapter and the glossary.
  const labels = ['9-1', 'A-1', 'A-2', '', 'B-1', 'G-1'];
  const parts = partsFrom([{ page: 1, chapter: 9, title: 'Last' }, { page: 2, appendix: 'A', title: 'Clearance Shorthand' }, { page: 5, appendix: 'B', title: 'Lesson Guide' }, { page: 6 }], labels);
  assert.deepEqual(parts.map((p) => [p.kind, p.appendix, p.pages]), [['chapter', undefined, [1, 1]], ['appendix', 'A', [2, 3]], ['appendix', 'B', [5, 5]], ['glossary', undefined, [6, 6]]]);
  const book = { parts: [{ slug: 'appendix-b-old-name', kind: 'appendix', appendix: 'B', title: 'Old Name' }, { slug: 'appendix-c-gone', kind: 'appendix', appendix: 'C', title: 'Gone' }] };
  const { candidates, problems } = planChanges(book, { edition: 'X', parts: parts.slice(1, 3) });
  assert.deepEqual(candidates.map((c) => [c.slug, c.appendix]), [['appendix-a-clearance-shorthand', 'A'], ['appendix-b-old-name', 'B']]);
  assert.deepEqual(problems, ['Appendix C: Gone is no longer listed on the FAA\'s page; it is still on the site.']);
});

test('an appendix that is one chart passes without words or headings, once accepted', () => {
  const chart = { ...good, words: 0, headings: 0, figures: 1 };
  assert.equal(regressions(chart, undefined).length, 2);
  assert.deepEqual(regressions(chart, chart), []);
});

test('a one-PDF handbook is found by the text of its link', () => {
  const html = '<a href="/f/FAA-H-8083-15B.pdf">Instrument Flying Handbook</a><a href="/f/errata.pdf">Errata</a>';
  const { pdf, edition } = bookOnPage(html, 'Instrument Flying Handbook');
  assert.match(pdf, /\/f\/FAA-H-8083-15B\.pdf$/);
  assert.equal(edition, 'FAA-H-8083-15B');
  assert.throws(() => bookOnPage(html, 'Weather Handbook'));
});

test('one part the site fails with does not hold back the others', async () => {
  const parts = [1, 2, 3, 4, 5, 6, 7, 8];
  let checks = 0;
  const without = (...bad) => async (some) => { checks++; return !some.some((p) => bad.includes(p)); };
  assert.deepEqual(await keepPassing(parts, without()), parts);
  assert.equal(checks, 1);
  checks = 0;
  assert.deepEqual(await keepPassing(parts, without(6)), [1, 2, 3, 4, 5, 7, 8]);
  assert.ok(checks <= 7, `${checks} checks`);
  assert.deepEqual(await keepPassing(parts, without(1, 8)), [2, 3, 4, 5, 6, 7]);
  assert.deepEqual(await keepPassing([1], without(1)), []);
  // Two parts that only fail together: the first stays.
  assert.deepEqual(await keepPassing([1, 2, 3], async (some) => !(some.includes(1) && some.includes(3))), [1, 2]);
});

test('new parts go into handbooks.json in reading order, without touching the original', () => {
  const books = { h: { edition: 'A', parts: [{ slug: '01-a', kind: 'chapter', chapter: 1, sha256: 'old' }, { slug: 'glossary', kind: 'glossary' }] } };
  const add = (part) => ({ id: 'h', part, edition: 'B' });
  const after = withParts(books, [
    add({ slug: 'appendix-b', kind: 'appendix', appendix: 'B' }), add({ slug: 'appendix-a', kind: 'appendix', appendix: 'A' }),
    add({ slug: '02-b', kind: 'chapter', chapter: 2 }), add({ slug: '01-a', kind: 'chapter', chapter: 1, sha256: 'new' }),
  ]);
  assert.deepEqual(after.h.parts.map((p) => p.slug), ['01-a', '02-b', 'appendix-a', 'appendix-b', 'glossary']);
  assert.deepEqual([after.h.parts[0].sha256, after.h.edition, books.h.parts[0].sha256, books.h.edition], ['new', 'B', 'old', 'A']);
});

test('--accept records what was converted here, or exactly the parts named', () => {
  const parts = [{ id: 'h', slug: 'new', measured: 5, written: 4 }, { id: 'h', slug: 'pulled', measured: 5, written: 9 }, { id: 'g', slug: 'never', measured: 0, written: 9 }];
  const slugs = (names) => toAccept(parts, names).map((p) => p.slug);
  assert.deepEqual(slugs([]), ['new']);
  assert.deepEqual(slugs(['h/pulled']), ['pulled']);
  assert.deepEqual(slugs(['h']), ['new', 'pulled']);
  assert.throws(() => slugs(['g']), /convert first: g\/never/);
  assert.throws(() => slugs(['h/nope']), /no such part/);
});

test('the report quotes the dead link or the failing test, not npm', () => {
  const link = '/ifh/x: ":Figure 5-25" (#start=a) lands on a paragraph without the figure';
  assert.equal(firstProblem(`npm error code 1\ncheck-headings: 1 problem(s) in dist:\n  ${link}\n`), link);
  assert.equal(firstProblem('✔ one\n✖ two is wrong (3ms)\nnpm error code 1'), '✖ two is wrong (3ms)');
  assert.equal(firstProblem('npm error code 1\nTypeError: x is not a function'), 'TypeError: x is not a function');
  assert.equal(firstProblem(''), undefined);
});
