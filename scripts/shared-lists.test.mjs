import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { glossaryEntries, sharedGlossary } from '../src/lib/references.mjs';
import { acronymsMarkdown, glossaryMarkdown, isSameWording, mergeAcronyms, mergeGlossaries } from '../src/lib/shared-lists.mjs';
import { marked, pieces, symbolsIn, withSubscripts } from '../src/lib/subscript.mjs';
import { otherNamesOf, symbolsOf } from './build-subscripts.mjs';

const book = (handbook, markdown) => ({ handbook, entries: glossaryEntries(markdown) });
const NAMES = { phak: 'PHAK', afh: 'AFH' };

test('one definition in two handbooks is one entry; two definitions are both kept', () => {
  const shared = mergeGlossaries([
    book('phak', '### Lift\n\nThe upward force on the wing of an airplane in flight.\n\n### Drag\n\nThe force that resists movement.\n'),
    book('afh', '### Lift\n\nThe upward force on the wing of an airplane, in flight.\n\n### Drag\n\nWhat slows an airplane down.\n'),
  ]);
  assert.deepEqual(shared.entries.map((e) => [e.heading, e.definitions.map((d) => d.from.join(' '))]), [['Drag', ['phak', 'afh']], ['Lift', ['phak afh']]]);
  // Each source opens that handbook's own entry, and is not this site's words: no box.
  assert.match(glossaryMarkdown(shared, NAMES), /### Lift\n\n<!--from phak afh-->\n\nThe upward force .* <small [^>]*>\(<a href="\/phak\/glossary#lift">PHAK<\/a>, <a href="\/afh\/glossary#lift">AFH<\/a>\)<\/small>$/);
});

test('a number that differs makes another definition', () => {
  const says = (feet) => `The altitude at which an airplane can climb no faster than ${feet} feet a minute.`;
  assert.equal(isSameWording(says(100), says(100)), true);
  assert.equal(isSameWording(says(100), says(50)), false);
});

test('V_MC and VMC stay two entries, and "See X." is left out beside a real definition where there is no X', () => {
  const { entries } = mergeGlossaries([
    book('phak', '### VMC\n\nSee visual conditions.\n\n### V<sub>MC</sub>\n\nMinimum control speed.\n'),
    book('afh', '### VMC\n\nWeather good enough to fly by sight.\n'),
  ]);
  assert.deepEqual(entries.map((e) => e.heading).sort(), ['VMC', 'V<sub>MC</sub>'].sort());
  assert.deepEqual(entries.find((e) => e.heading === 'VMC').definitions.map((d) => d.from[0]), ['afh']);
});

test('headings named as one term share an entry, which links find by either name', () => {
  const shared = mergeGlossaries([book('phak', '### Wings\n\nThey lift.\n'), book('afh', '### Wing\n\nIt lifts.\n')], { same: [['Wing', 'Wings'], ['Wing', 'Wnig']], notes: { Wing: 'Beside V_X.' } });
  assert.deepEqual(shared.entries.map((e) => e.heading), ['Wing']);
  assert.equal(shared.headingOf('Wings'), 'Wing');
  assert.deepEqual(shared.unknown, ['Wnig']);
  assert.match(glossaryMarkdown(shared, NAMES), /\n\n<ins>\n\nBeside V<sub>X<\/sub>\.\n\n<\/ins>$/);
  assert.deepEqual(shared.see, [], '"Wings" would stand beside "Wing"');
});

test('an entry that only names another one is a line that opens it', () => {
  const shared = mergeGlossaries([
    book('phak', '### ADC\n\nSee air data computer.\n\n### Air data computer (ADC)\n\nIt computes.\n\n### OM\n\nOuter marker.\n\n### Outer marker\n\nA beacon.\n\n### SSR\n\nSee secondary radar.\n'),
    book('ifh', '### ADC\n\nSee air data computer.\n'),
  ]);
  assert.deepEqual(shared.entries.map((e) => e.heading), ['Air data computer (ADC)', 'Outer marker', 'SSR']);
  assert.deepEqual(shared.see, [{ heading: 'ADC', to: 'Air data computer (ADC)', letters: [] }, { heading: 'OM', to: 'Outer marker', letters: [] }]);
  assert.equal(shared.headingOf('ADC'), 'Air data computer (ADC)');
  assert.deepEqual(shared.deadEnds, ['SSR: See secondary radar.']);
  const markdown = glossaryMarkdown(shared, NAMES);
  assert.match(markdown, /<div class="see" data-pagefind-ignore><h3 id="adc"><a href="#adc">ADC<\/a><\/h3> \(<a class="xref" href="#AirdatacomputerADC"><span class="colon">:<\/span><ins>Air data computer<\/ins><\/a>\)/);
  assert.match(markdown, /A beacon\. .*\n\n<ins>\n\nAlso called: OM\.\n\n<\/ins>/); // so that a search for it finds the entry
  assert.doesNotMatch(markdown, /Also called: ADC/);
});

test('two entries that only name each other both stay', () => {
  const { entries } = mergeGlossaries([book('phak', '### Bank\n\nSee roll.\n\n### Roll\n\nSee bank.\n')]);
  assert.deepEqual(entries.map((e) => e.heading), ['Bank', 'Roll']);
});

test('a symbol is one entry with its name, and says what its letters stand for', () => {
  const books = [book('phak', '### V<sub>A</sub>\n\nSee maneuvering speed.\n\n### Maneuvering speed (V<sub>A</sub>)\n\nA speed.\n'), book('afh', '### V<sub>A</sub>\n\nThe rough air speed.\n\n### V<sub>NE</sub>\n\nA limit.\n')];
  const shared = mergeGlossaries(books, { same: [['Maneuvering speed (V_A)', 'V_A']], letters: { V_NE: '**N**ever **E**xceed', V_A: 'No word for **A**.', V_Q: 'none' } });
  assert.deepEqual(shared.entries.map((e) => [e.heading, e.definitions.map((d) => d.text)]), [['Maneuvering speed (V<sub>A</sub>)', ['A speed.', 'The rough air speed.']], ['V<sub>NE</sub>', ['A limit.']]]);
  assert.deepEqual(shared.see.map((s) => s.heading), ['V<sub>A</sub>']);
  assert.deepEqual(shared.unknown, ['V_Q']);
  const markdown = glossaryMarkdown(shared, NAMES);
  assert.match(markdown, /### V<sub>NE<\/sub>\n\n<p class="letters"><ins><strong>N<\/strong>ever <strong>E<\/strong>xceed<\/ins><\/p>\n\n/);
  const sentence = '<p><ins>No word for <strong>A</strong>.</ins></p>';
  assert.ok(markdown.includes(`### Maneuvering speed (V<sub>A</sub>)\n\n${sentence}\n\n`));
  assert.ok(markdown.includes(`<ins>Maneuvering speed</ins></a>) ${sentence}</div>`));
});

test('the letters in bold spell the symbol they explain', () => {
  const { letters } = JSON.parse(readFileSync(new URL('../sources/glossary.json', import.meta.url), 'utf8'));
  const spelled = (text) => [...text.matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1]).join('');
  for (const [symbol, text] of Object.entries(letters)) assert.equal(spelled(text), symbol.replace(/[_/]/g, ''), symbol);
});

test('no entry of the real glossary only says to see another', () => {
  const { entries, deadEnds } = sharedGlossary();
  assert.deepEqual(entries.filter((e) => e.definitions.every((d) => /^See /.test(d.text))).map((e) => e.heading), []);
  assert.deepEqual(deadEnds, []);
});

test('"See X." is left out of the entry X is now part of', () => {
  const { entries, see } = mergeGlossaries([book('afh', '### Coefficient of lift\n\nSee lift coefficient.\n\n### Lift coefficient\n\nLift over pressure and area.\n')], { same: [['Coefficient of lift', 'Lift coefficient']] });
  assert.deepEqual(entries.map((e) => [e.heading, e.definitions.map((d) => d.text)]), [['Coefficient of lift', ['Lift over pressure and area.']]]);
  assert.deepEqual(see.map((s) => s.heading), ['Lift coefficient']); // which is under another letter
});

test('one meaning of an acronym in two handbooks is one entry, and two explanations of it are reported', () => {
  const page = (text) => ({ own: [{ abbr: 'V_X', expansion: 'climb speed', heading: 'VX (climb speed)', text }], glossary: [{ abbr: 'CAS', href: '/glossary#CAS', term: 'Calibrated airspeed (CAS)' }] });
  const merged = mergeAcronyms([{ handbook: 'phak', page: page('Steep.') }, { handbook: 'afh', page: page('Steepest.') }]);
  assert.deepEqual(merged.conflicts, [{ heading: 'VX (climb speed)', texts: ['Steep.', 'Steepest.'] }]);
  const markdown = acronymsMarkdown(merged, NAMES);
  assert.match(markdown, /### V<sub>X<\/sub> \(climb speed\)\n\n<!--from phak afh-->\n\n<ins>\n\nSteep\. .*\n\n<\/ins>/);
  assert.match(markdown, /- \[:CAS\]\(\/glossary#CAS\): Calibrated airspeed\n\n<\/div>$/);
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

test('search is told the other names of an entry, by the entry’s address', () => {
  const html = '<h3 id="moment-arm">Moment arm</h3><p>A distance.</p><div class="see"><h3 id="arm"><a href="#arm">Arm</a></h3> <a class="xref" href="#Momentarm">:<ins>Moment arm</ins></a></div>';
  assert.deepEqual(otherNamesOf(html, '/glossary'), { '/glossary#moment-arm': ['Arm'] });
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
