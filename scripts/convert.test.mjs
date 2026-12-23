import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rightColumn } from '../tools/convert/columns.mjs';
import { joinHyphens, joinWords } from '../tools/convert/hyphens.mjs';
import { gapsInLine, joinFractions } from '../tools/convert/pdf-layout.mjs';

const line = (x, y, w, str = 'words', type = 'body') => ({ x, y, w, size: 10, str, role: { type } });
const column = (x, w, n, from = 700) => Array.from({ length: n }, (_, i) => line(x, from - 12 * i, w));

test('the right column starts at its margin, which the left column never crosses', () => {
  assert.equal(rightColumn([...column(72, 237, 20), ...column(321, 237, 20)], 612), 321);
  assert.equal(rightColumn(column(72, 460, 20), 612), undefined);
  // A table's last column inside the left column is not it.
  assert.equal(rightColumn([...column(72, 237, 20), ...column(290, 15, 4, 300), ...column(321, 237, 20)], 612), 321);
});

test('a right column that is nearly all lists still takes its headings and opening sentences', () => {
  const left = column(72, 237, 40);
  const list = Array.from({ length: 6 }, (_, i) => [line(330, 600 - 36 * i, 8, `${i + 1}.`), line(348, 600 - 36 * i, 210), line(348, 588 - 36 * i, 210)]).flat();
  // IFH chapter 7: these two were read as part of the left column's text.
  const runs = [...left, line(321, 650, 23, 'Trim', 'heading'), line(321, 630, 207, 'Trim errors usually result from the following faults:'), ...list];
  assert.equal(rightColumn(runs, 612), 321);
  // Italics in the middle of a left-column line do not start a column.
  assert.equal(rightColumn([...left.slice(0, 2), line(72, 400, 250, 'see'), line(323, 400, 20, 'Figure'), ...list], 612), 330);
});

test('the raised numerator of a fraction joins its slash, apart from a whole number before it', () => {
  const run = (x, y, w, size, str) => ({ x, y, w, size, str, font: 'Times' });
  const read = (runs) => { joinFractions(runs); return runs.filter((r) => r.y === 100 && r.size === 10).sort((a, b) => a.x - b.x).map((r) => r.str).join(''); };
  assert.equal(read([run(60, 100, 40, 10, 'about '), run(100, 103.2, 2.8, 5.5, '1'), run(102.8, 100, 20, 10, '⁄28 of')]), 'about 1⁄28 of');
  assert.equal(read([run(60, 100, 40, 10, 'for 1'), run(100, 103.2, 2.8, 5.5, '1'), run(102.8, 100, 20, 10, '⁄2 minutes')]), 'for 1 1⁄2 minutes');
  // An exponent before a slash that is not raised over it stays an exponent.
  assert.equal(read([run(60, 100, 40, 10, 'x'), run(90, 103.2, 2.8, 5.5, '2'), run(102.8, 100, 20, 10, '⁄2')]), 'x⁄2');
});

test('a picture can stand at the start or the end of a line', () => {
  const line = (y, ...runs) => ({ y, runs: runs.map(([x, w, str]) => ({ x, w, str })) });
  const lines = [line(118, [321, 237, 'If the triangle is solid']), line(106, [333, 98, ', a report'], [434, 50, '[Figure 1-4]']), line(94, [321, 237, 'and VORs'])];
  const gaps = gapsInLine(lines[1], lines).map(({ r, next }) => [r.x + r.w, next.x]);
  assert.deepEqual(gaps, [[321, 333], [431, 434], [484, 558]]);
  // Nothing beside the first line reaches further than it does.
  assert.deepEqual(gapsInLine(lines[0], lines).map(({ r, next }) => next.x - r.x - r.w), [0, 0]);
});

test('words broken over two lines are whole again', () => {
  assert.equal(joinHyphens('and cross- check it; go- arounds'), 'and cross-check it; go-arounds');
  assert.equal(joinHyphens('high- and low-wing, two- to three-day'), 'high- and low-wing, two- to three-day');
  assert.equal(joinHyphens('<figure>cross- check</figure>'), '<figure>cross- check</figure>');
  const words = new Set(['compressor', 'low', 'wing', 'ex']);
  assert.equal(joinWords('com- pressor, atmo- spheric, low- wing', words), 'compressor, atmospheric, low- wing');
});
