// What the converter does for a handbook made in Word (the Aviation Weather Handbook).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';
import { checkLink } from './check-headings.mjs';
import { endsEarly, fullGrid, joinGrids, tableMarkdown } from '../tools/convert/tables.mjs';
import { findTables, readWordPage, sameReport } from '../tools/convert/word-page.mjs';
import { pagesOutside, partsFromFooters } from '../tools/update/split-book.mjs';
import { bookOnPage } from '../tools/update/faa-page.mjs';
import { tableHash } from '../src/lib/nutshell-match.mjs';

const run = (str, x, y, size = 11, font = 'TimesNewRomanPSMT') => ({ str, x, y, w: str.length * size * 0.45, size, font });
const BOLD = 'TimesNewRomanPS-BoldMT';
const ITALIC = 'TimesNewRomanPS-ItalicMT';
const across = (y, x0, x1) => ({ kind: 'path', x0, x1, y0: y - 0.25, y1: y + 0.25 });
const down = (x, y0, y1) => ({ kind: 'path', x0: x - 0.25, x1: x + 0.25, y0, y1 });

/** Two columns and three rows at x 100 to 300; the first column of the last two rows is one cell. */
const ruled = [
  across(700, 100, 300), across(680, 100, 300), across(660, 200, 300), across(640, 100, 300),
  down(100, 640, 700), down(200, 640, 700), down(300, 640, 700),
];
const words = [run('Code', 105, 686, 10, BOLD), run('Meaning', 205, 686, 10, BOLD), run('RA', 105, 666, 10), run('Rain', 205, 666, 10), run('Drizzle', 205, 646, 10)];

test('a table is read from the lines around its cells', () => {
  const [table, ...more] = findTables(words, ruled);
  assert.equal(more.length, 0);
  assert.equal(table.rows.length, 3);
  assert.deepEqual(table.rows.map((r) => r.map((c) => c.runs.map((o) => o.str).join(' '))), [['Code', 'Meaning'], ['RA', 'Rain'], ['', 'Drizzle']]);
  assert.equal(table.rows[2][0].up, true, 'the last row carries on the cell above');
});

test('a frame around a picture is no table, and a picture elsewhere on the page changes nothing', () => {
  const picture = { kind: 'image', x0: 101, x1: 299, y0: 641, y1: 699 };
  assert.equal(findTables([], [...ruled, picture]).length, 0);
  assert.equal(findTables(words, [...ruled, { kind: 'image', x0: 90, x1: 500, y0: 100, y1: 500 }]).length, 1);
});

const cell = (col, text, more = {}) => ({ col, span: 1, up: false, text, bold: false, ...more });

test('merged cells are repeated, and headings over several columns are joined to them', () => {
  const grid = fullGrid([
    [cell(0, '**Effect**', { bold: true }), cell(1, '**Threshold**', { span: 2, bold: true })],
    [cell(0, '', { up: true }), cell(1, '**MOD**', { bold: true }), cell(2, '**SEV**', { bold: true })],
    [cell(0, 'GNSS'), cell(1, '0.5'), cell(2, '0.8')],
    [cell(0, '', { up: true }), cell(1, '0.4'), cell(2, '0.7')],
  ], 3);
  assert.equal(tableMarkdown(grid), ['| Effect | Threshold: MOD | Threshold: SEV |', '| --- | --- | --- |', '| GNSS | 0.5 | 0.8 |', '| GNSS | 0.4 | 0.7 |'].join('\n'));
});

test('a row right across names a group, and one at the bottom is a note under the table', () => {
  const wide = (text) => [cell(0, text, { span: 2, bold: true })];
  const grid = fullGrid([[cell(0, '**A**', { bold: true }), cell(1, '**B**', { bold: true })], wide('**Analysis**'), [cell(0, 'x|y'), cell(1, '1')], wide('Note.')], 2);
  assert.equal(tableMarkdown(grid), '| A | B |\n| --- | --- |\n| **Analysis** |   |\n| x\\|y | 1 |\n\nNote.');
});

test('a table that goes on over the page is joined without its repeated heading', () => {
  const row = (...t) => t.map((text) => ({ text }));
  assert.deepEqual(joinGrids([row('A', 'B'), row('1', '2')], [row('A', 'B'), row('3', '4')]), [row('A', 'B'), row('1', '2'), row('3', '4')]);
});

test('numbered headings, second lines included, get their level from the number', () => {
  const { runs } = readWordPage({ runs: [run('24.4.3', 72, 700, 13), run('Aviation Routine Weather', 110, 700, 13), run('Report', 110, 685, 13), run('The METAR', 72, 660)], boxes: [] });
  assert.deepEqual(runs.map((r) => r.role.level ?? r.role.type), [3, 3, 3, 'body']);
});

test('a credit between a figure and its caption goes with the caption', () => {
  const { runs } = readWordPage({ runs: [run('(Source: Bedard, 1993)', 90, 325, 10, ITALIC), run('Figure 16-10. Rotor', 72, 306, 10), run('Text goes on.', 72, 280)], boxes: [] });
  const label = runs.find((r) => r.role.type === 'captionLabel');
  assert.equal(label.str, 'Figure 16-10.');
  assert.equal(label.legend, '(Source: Bedard, 1993)');
  assert.equal(runs.find((r) => r.str === 'Rotor').role.type, 'captionText');
  assert.equal(runs.at(-1).role.type, 'body');
});

test('footnotes are taken from under their rule, with their numbers', () => {
  const rule = { kind: 'path', x0: 72, x1: 216, y0: 95, y1: 95.5 };
  const { runs, notes } = readWordPage({ runs: [run('A wave cyclone', 72, 690), run('3', 135, 694, 7), run('3', 72, 82, 6.5), run('Not a tornado.', 76, 78, 10)], boxes: [rule] });
  assert.equal(runs.length, 2);
  assert.deepEqual(notes.map((n) => [n.number, n.runs.map((r) => r.str).join('')]), [['3', 'Not a tornado.']]);
  const cut = readWordPage({ runs: [run('goes on from the page before.', 76, 78, 10)], boxes: [rule] });
  assert.deepEqual(cut.notes.map((n) => n.number), ['?'], 'text under the rule without a number is kept, to be reported');
});

test('Word’s own error text is left out', () => {
  const { runs } = readWordPage({ runs: [run('see', 72, 700), run('Error! Reference source not', 95, 700, 11, BOLD), run('found.', 72, 687, 11, BOLD), run('found.', 72, 600, 11, BOLD)], boxes: [] });
  assert.deepEqual(runs.map((r) => r.role.type), ['body', 'skip', 'skip', 'body']);
});

test('a book without page labels is split by its footers', () => {
  assert.deepEqual(partsFromFooters(['', 'Chapter 4, The Earth’s Atmosphere 4-1', 'Chapter 4, The Earth’s Atmosphere 4-2', '', 'Chapter 5, Heat and Temperature 5-1', 'Appendix A, Cloud Types A-1']).parts, [
    { kind: 'chapter', chapter: 4, title: 'The Earth’s Atmosphere', pages: [2, 3] },
    { kind: 'chapter', chapter: 5, title: 'Heat and Temperature', pages: [5, 5] },
    { kind: 'appendix', appendix: 'A', title: 'Cloud Types', pages: [6, 6] },
  ]);
});

test('a table link must reach the table under its caption', () => {
  const { document } = parseHTML('<main><p>Table 4-1. Gases</p><p>By volume</p><div><table><tr><td>N</td></tr></table></div></main>');
  assert.equal(checkLink(document, tableHash('Table 4-1. Gases', 3)), null);
  assert.match(checkLink(document, tableHash('Table 4-1. Gases', 2)), /does not reach the table/);
});

test('the link to a book may carry the letter of its edition', () => {
  const page = (name) => `<a href="/sites/faa.gov/files/${name}">${name}</a><a href="/other.pdf">Other</a>`;
  assert.deepEqual(bookOnPage(page('FAA-H-8083-28C.pdf'), 'FAA-H-8083-28*.pdf'), { pdf: 'https://www.faa.gov/sites/faa.gov/files/FAA-H-8083-28C.pdf', edition: 'FAA-H-8083-28C' });
  assert.throws(() => bookOnPage(page('FAA-H-8083-280.pdf'), 'FAA-H-8083-28*.pdf'));
});

test('a double border is one line', () => {
  const double = ruled.flatMap((b) => (b.x1 - b.x0 > 1 ? [b, { ...b, y0: b.y0 - 3, y1: b.y1 - 3 }] : [b, { ...b, x0: b.x0 + 3, x1: b.x1 + 3 }]));
  const [table] = findTables(words, double);
  assert.deepEqual([table.xs.length, table.ys.length], [3, 4]);
});

test('a raised figure is put on its line, to one side of it', () => {
  const { runs } = readWordPage({ runs: [run('10 m', 72, 700), run('2', 72 + 4 * 11 * 0.45, 705, 7), run('CH', 72, 600), run('4', 72 + 2 * 11 * 0.45, 597, 7)], boxes: [] });
  assert.deepEqual(runs.map((r) => r.y), [700, 702, 600, 598]);
});

test('only the two-inch line at the margin starts the footnotes', () => {
  const text = () => [run('Text above.', 72, 690), run('Text below.', 72, 78, 10)];
  for (const [x0, x1] of [[72, 540], [200, 344]]) assert.equal(readWordPage({ runs: text(), boxes: [{ kind: 'path', x0, x1, y0: 95, y1: 95.5 }] }).notes.length, 0);
  assert.equal(readWordPage({ runs: text(), boxes: [{ kind: 'path', x0: 72, x1: 216, y0: 95, y1: 95.5 }] }).notes.length, 1);
});

test('the photograph behind a cover page is no figure', () => {
  const photo = { kind: 'image', x0: 0, x1: 612, y0: 0, y1: 792 };
  assert.deepEqual(readWordPage({ runs: [run('Text on it.', 72, 600)], boxes: [photo, { ...photo, x0: 80, x1: 500, y0: 100, y1: 700 }] }).boxes, []);
  assert.equal(readWordPage({ runs: [], boxes: [{ ...photo, x0: 80, x1: 500 }] }).boxes.length, 1);
});

test('a table the FAA numbers as a figure is shown as a picture', () => {
  const page = (caption) => readWordPage({ runs: [...words.map((r) => ({ ...r })), run(caption, 100, 622, 10)], boxes: ruled });
  assert.equal(page('Table 13-5. Stability').tables.length, 1);
  const figure = page('Figure 13-5. Stability');
  assert.equal(figure.tables.length, 0);
  assert.equal(figure.runs.find((r) => r.str === 'Rain').role.type, 'figure');
});

test('the second-level bullet, a letter o, becomes a bullet', () => {
  const { runs } = readWordPage({ runs: [run('o', 108, 700, 11, 'CourierNewPSMT'), run('Surface', 126, 700), run('o', 72, 600, 11, 'CourierNewPSMT')], boxes: [] });
  assert.deepEqual(runs.map((r) => r.str), ['•', 'Surface', 'o']);
});

test('a cell’s line that had room for the next word was ended on purpose', () => {
  const cellLine = (x, text) => { const r = run(text, x, 0, 10); return { x0: r.x, x1: r.x + r.w, runs: [r] }; };
  // The cell is 100 wide, and a letter 4.5.
  assert.equal(endsEarly(cellLine(105, 'SPC'), cellLine(105, 'AWW'), 100, 200), true);
  assert.equal(endsEarly(cellLine(105, 'Communication head'), cellLine(105, 'er with issuance'), 100, 200), false);
  // "pressure-" alone could have followed "a high", with 4 to spare: too close to call, except in type of one width.
  const code = (l) => ({ ...l, runs: l.runs.map((r) => ({ ...r, font: 'CourierNewPSMT' })) });
  assert.equal(endsEarly(cellLine(105, 'a high to'), cellLine(105, 'pressure-dependent'), 100, 200), false);
  assert.equal(endsEarly(code(cellLine(105, 'a high to')), code(cellLine(105, 'pressure-dependent')), 100, 200), true);
  assert.equal(endsEarly(cellLine(105, 'a high to'), cellLine(105, '- pressure'), 100, 200), true, 'an item of a list');
  assert.equal(endsEarly(cellLine(165, 'SPC'), cellLine(165, 'AWW'), 100, 250), true, 'centered');
  assert.equal(endsEarly({ x0: 105, x1: 108, runs: [run('1', 105, 0, 6.5)] }, cellLine(108, 'Ends'), 100, 200), false, 'the number of a note');
});

test('a note over several rows and columns is written once, and so is a cell as wide as its heading', () => {
  const b = { bold: true };
  const grid = fullGrid([
    [cell(0, '**Product**', { ...b, span: 2 }), cell(2, '**Section**', b)],
    [cell(0, 'SIGMET', { span: 2 }), cell(2, '26.2')],
    [cell(0, 'Surface'), cell(1, 'METAR'), cell(2, '24.4')],
  ], 3);
  assert.equal(tableMarkdown(grid), '| Product |   | Section |\n| --- | --- | --- |\n| SIGMET |   | 26.2 |\n| Surface | METAR | 24.4 |');
  const corner = fullGrid([
    [cell(0, '**A**', b), cell(1, '**B**', b), cell(2, '**C**', b)],
    [cell(0, '1'), cell(1, '2'), cell(2, '3')],
    [cell(0, '4'), cell(1, 'Note', { span: 2 })],
    [cell(0, '5'), cell(1, '', { span: 2, up: true })],
  ], 3);
  assert.equal(corner.slice(2).flat().filter((c) => c.text === 'Note').length, 2, 'over B and C, which are different, but in one row');
});

test('a report goes on at the top of the next page', () => {
  assert.equal(sameReport({ page: 4, col: 0, y: 80 }, { page: 5, col: 0, y: 700 }), true);
  assert.equal(sameReport({ page: 4, col: 0, y: 700 }, { page: 4, col: 0, y: 688 }), true);
  assert.equal(sameReport({ page: 4, col: 0, y: 700 }, { page: 4, col: 0, y: 640 }), false);
  assert.equal(sameReport(null, { page: 4, col: 0, y: 640 }), false);
});

test('the introduction on the title page of a part goes with its first chapter, and a page in no chapter is reported', () => {
  const footers = ['iii', '', 'Chapter 1, Wind 1-1', '', 'Chapter 1, Wind 1-3', '', 'Chapter 2, Rain 2-1', 'Chapter 1, Wind 1-4', 'Chapter 2, Rain 2-3', '', ''];
  const page = (text = '', title = false) => ({ text, title });
  const pages = [page('Preface'), page('', true), page('Wind is', true), page('Full-page chart'), page('More'), page('Five types of', true), page('Rain is', true), page('x'), page('y'), page('An afterword'), page(' Aviation Weather Handbook Feedback Form')];
  const { parts, problems } = partsFromFooters(footers, pages);
  assert.deepEqual(parts.map((p) => p.pages), [[3, 5], [6, 9]]);
  assert.equal(problems.length, 2);
  assert.match(problems[0], /^page 8 .*“Chapter 1, Wind 1-4”/);
  assert.match(problems[1], /^page 10 .*“An afterword/);
  // Without a title it may as well be the end of the chapter before.
  pages[5].title = false;
  assert.deepEqual([partsFromFooters(footers, pages).parts[1].pages[0], partsFromFooters(footers, pages).problems.length], [7, 3]);
  assert.deepEqual(pagesOutside([{ pages: [2, 3] }], ['i', '1-1', '1-2', 'I-1']), []);
  assert.match(pagesOutside([{ pages: [2, 3] }], ['i', '1-1', '1-2', '1-3', 'I-1'])[0], /^pages 1-3 /);
});
