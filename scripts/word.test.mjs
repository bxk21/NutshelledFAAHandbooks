// What the converter does for a handbook made in Word (the Aviation Weather Handbook).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';
import { checkLink } from './check-headings.mjs';
import { fullGrid, joinGrids, tableMarkdown } from '../tools/convert/tables.mjs';
import { findTables, readWordPage } from '../tools/convert/word-page.mjs';
import { partsFromFooters } from '../tools/update/split-book.mjs';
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
  assert.deepEqual(partsFromFooters(['', 'Chapter 4, The Earth’s Atmosphere 4-1', 'Chapter 4, The Earth’s Atmosphere 4-2', '', 'Chapter 5, Heat and Temperature 5-1', 'Appendix A, Cloud Types A-1']), [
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
