import assert from 'node:assert/strict';
import { test } from 'node:test';
import { regressions } from '../tools/convert/quality.mjs';
import { currentHandbook, download, editionOnPage, partsOnPage, pdfOnPage } from '../tools/update/faa-page.mjs';
import { planChanges } from '../tools/update/plan.mjs';

const PAGE = 'https://www.faa.gov/handbooks/phak';

test('reads the parts, the edition and the PDF off the FAA’s pages', () => {
  const html = '<h1>FAA-H-8083-25D</h1><a href="/handbooks/phak/ch-1">Chapter 1: Introduction To Flying</a><a href="/handbooks/phak/gl">Glossary</a><a href="/other">Chapter 9: Not This Book</a>';
  assert.deepEqual(partsOnPage(html, PAGE).map((p) => [p.kind, p.chapter, p.title]), [['chapter', 1, 'Introduction To Flying'], ['glossary', undefined, 'Glossary']]);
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
  assert.deepEqual(problems, ['Old is no longer listed on the FAA\'s page; it is still on the site.']);
});

const good = { words: 1000, headings: 10, figures: 5, captionsWithoutArt: [], emptyCaptions: [], figureNumberGaps: [], leftoverRuns: 1, unknownFonts: [], garbledFormulas: [], tableRows: [] };

test('a conversion passes when it loses nothing new', () => {
  assert.deepEqual(regressions({ ...good, words: 900 }, good), []);
  assert.deepEqual(regressions({ ...good, unknownFonts: ['Odd'] }, { ...good, unknownFonts: ['Odd'] }), []);
});

test('a conversion is refused when a figure, text or symbol goes missing', () => {
  assert.equal(regressions({ ...good, captionsWithoutArt: ['5-1'] }, good).length, 1);
  assert.equal(regressions({ ...good, emptyCaptions: ['8-3'] }, good).length, 1);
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
