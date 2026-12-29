import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { glossaryEntries } from '../src/lib/references.mjs';
import { acronymsMarkdown, glossaryMarkdown, isSameWording, mergeAcronyms, mergeGlossaries } from '../src/lib/shared-lists.mjs';
import { marked, pieces, symbolsIn, withSubscripts } from '../src/lib/subscript.mjs';
import { symbolsOf } from './build-subscripts.mjs';

const book = (handbook, markdown) => ({ handbook, entries: glossaryEntries(markdown) });
const NAMES = { phak: 'PHAK', afh: 'AFH' };

test('one definition in two handbooks is one entry; two definitions are both kept', () => {
  const { entries } = mergeGlossaries([
    book('phak', '### Lift\n\nThe upward force on the wing of an airplane in flight.\n\n### Drag\n\nThe force that resists movement.\n'),
    book('afh', '### Lift\n\nThe upward force on the wing of an airplane, in flight.\n\n### Drag\n\nWhat slows an airplane down.\n'),
  ]);
  assert.deepEqual(entries.map((e) => [e.heading, e.definitions.map((d) => d.from.join(' '))]), [['Drag', ['phak', 'afh']], ['Lift', ['phak afh']]]);
  assert.match(glossaryMarkdown(entries, NAMES), /### Lift\n\n<!--from phak afh-->\n\nThe upward force .* <ins><small .*\(PHAK, AFH\)<\/small><\/ins>$/);
});

test('a number that differs makes another definition', () => {
  const says = (feet) => `The altitude at which an airplane can climb no faster than ${feet} feet a minute.`;
  assert.equal(isSameWording(says(100), says(100)), true);
  assert.equal(isSameWording(says(100), says(50)), false);
});

test('V_MC and VMC stay two entries, and "See X." comes after a real definition', () => {
  const { entries } = mergeGlossaries([
    book('phak', '### VMC\n\nSee visual conditions.\n\n### V<sub>MC</sub>\n\nMinimum control speed.\n'),
    book('afh', '### VMC\n\nWeather good enough to fly by sight.\n'),
  ]);
  assert.deepEqual(entries.map((e) => e.heading).sort(), ['VMC', 'V<sub>MC</sub>'].sort());
  assert.deepEqual(entries.find((e) => e.heading === 'VMC').definitions.map((d) => d.from[0]), ['afh', 'phak']);
});

test('headings named as one term share an entry, which links find by either name', () => {
  const shared = mergeGlossaries([book('phak', '### Wings\n\nThey lift.\n'), book('afh', '### Wing\n\nIt lifts.\n')], { same: [['Wing', 'Wings'], ['Wing', 'Wnig']], notes: { Wing: 'Beside V_X.' } });
  assert.deepEqual(shared.entries.map((e) => e.heading), ['Wing']);
  assert.equal(shared.headingOf('Wings'), 'Wing');
  assert.deepEqual(shared.unknown, ['Wnig']);
  assert.match(glossaryMarkdown(shared.entries, NAMES), /\n\n<ins>\n\n\*\*Site note:\*\* Beside V<sub>X<\/sub>\.\n\n<\/ins>$/);
});

test('"See X." is left out of the entry X is now part of', () => {
  const { entries } = mergeGlossaries([book('afh', '### Coefficient of lift\n\nSee lift coefficient.\n\n### Lift coefficient\n\nLift over pressure and area.\n')], { same: [['Coefficient of lift', 'Lift coefficient']] });
  assert.deepEqual(entries.map((e) => [e.heading, e.definitions.map((d) => d.text)]), [['Coefficient of lift', ['Lift over pressure and area.']]]);
});

test('one meaning of an acronym in two handbooks is one entry, and two explanations of it are reported', () => {
  const page = (text) => ({ own: [{ abbr: 'V_X', expansion: 'climb speed', heading: 'VX (climb speed)', text }], glossary: [{ abbr: 'CAS', href: '/glossary#CAS', term: 'Calibrated airspeed (CAS)' }] });
  const merged = mergeAcronyms([{ handbook: 'phak', page: page('Steep.') }, { handbook: 'afh', page: page('Steepest.') }]);
  assert.deepEqual(merged.conflicts, [{ heading: 'VX (climb speed)', texts: ['Steep.', 'Steepest.'] }]);
  const markdown = acronymsMarkdown(merged, NAMES);
  assert.match(markdown, /### V<sub>X<\/sub> \(climb speed\)\n\n<!--from phak afh-->\n\n<ins>\n\nSteep\. .*\n\n<\/ins>/);
  assert.match(markdown, /- \[:CAS\]\(\/glossary#CAS\): Calibrated airspeed$/);
});

test('a subscript survives as V_X, and comes back in plain text', () => {
  assert.equal(marked('Best angle of climb (V<sub>X</sub>)'), 'Best angle of climb (V_X)');
  assert.deepEqual(pieces('At V_NE, stop'), [['At V', false], ['NE', true], [', stop', false]]);
  assert.equal(withSubscripts('<mark>VX</mark>, VXSE and L/DMAX', ['V_X', 'V_XSE', 'L/D_MAX']), '<mark>V<sub>X</sub></mark>, V<sub>XSE</sub> and L/D<sub>MAX</sub>');
});

test('letters that are a speed here and something else there are left plain', () => {
  assert.deepEqual(symbolsIn('<p>V<sub>X</sub> and L/D<sub>MAX</sub></p>'), ['V_X', 'L/D_MAX']);
  assert.deepEqual(symbolsIn('<p>Below V<sub>MC</sub> in VMC</p>'), []);
});

test('symbols are listed by the section they are in', () => {
  const html = '<article data-pagefind-body><h1>Climbs</h1><p>V<sub>Y</sub></p><h2 id="steep">Steep</h2><p>V<sub>X</sub></p></article>';
  assert.deepEqual(symbolsOf(html, '/a'), { '/a': ['V_Y'], '/a#steep': ['V_X'] });
});

test('no speed in the text has lost its subscript', () => {
  const PLAIN = /(?<![A-Za-z0-9])(V(S0|S1|SO|FE|NE|NO|MCA|MCG|YSE|XSE|REF|MO|SSE|X|Y|LE|LO|LOF|EF|S)|M?MO|L\/D ?MAX|CL-MAX)(?![A-Za-z0-9])/g;
  const allowed = ['MO']; // Missouri
  const root = new URL('../src/content/handbooks/', import.meta.url);
  const found = [];
  for (const file of readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.md'))) {
    const text = readFileSync(new URL(file.replace(/\\/g, '/'), root), 'utf8').replace(/ (alt|data-figure-words)="[^"]*"/g, '');
    for (const m of text.matchAll(PLAIN)) if (!allowed.includes(m[1])) found.push(`${file}: …${text.slice(Math.max(0, m.index - 30), m.index + 20)}…`);
  }
  assert.deepEqual(found, []);
});
