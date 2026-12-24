import assert from 'node:assert/strict';
import { test } from 'node:test';
import { definitionsIn, expansionKey, isCoded } from '../src/lib/acronyms.mjs';
import { buildReferences } from '../src/lib/references.mjs';

const found = (text) => definitionsIn(text).map((d) => [d.abbr, d.expansion]);

test('reads "expansion (ABC)" and "ABC (expansion)"', () => {
  assert.deepEqual(found('The critical angle of attack (AOA) is fixed.'), [['AOA', 'angle of attack']]);
  assert.deepEqual(found('ILS (instrument landing system) guides it.'), [['ILS', 'instrument landing system']]);
  assert.deepEqual(found('Automatic Dependent Surveillance−Broadcast (ADS−B) reports.').map(([a]) => a), ['ADS-B']);
});

test('a parenthesis that does not spell the acronym is not a definition', () => {
  assert.deepEqual(found('Turn the knob slowly (VOR) and wait.'), []);
});

test('two spellings of one expansion are one meaning', () => {
  assert.equal(expansionKey('Angles of Attack'), expansionKey('angle-of-attack'));
});

test('coded lines are told from prose', () => {
  assert.equal(isCoded('METAR KGGG 161753Z AUTO 14021G26KT 3/4SM'), true);
  assert.equal(isCoded('The VOR and the ILS are ground stations.'), false);
});

test('an acronym nothing explains is reported; a word in capitals is not', () => {
  const refs = buildReferences({ handbook: 'x', parts: [{ slug: 'a', chapter: 1, title: 'A', markdown: '## Introduction\n\nThe QXZ is on. DO NOT stop, do go, and not yet.\n' }] });
  assert.deepEqual(refs.unexplained().map((u) => u.abbr), ['QXZ', 'DO']);
});

test('an acronym the text spells out gets an entry even when nobody wrote one', () => {
  const refs = buildReferences({ handbook: 'x', parts: [{ slug: 'a', chapter: 1, title: 'A', markdown: '## Introduction\n\nThe new landing guidance unit (LGU) helps.\n' }] });
  assert.deepEqual(refs.acronymPage().own.map((a) => a.heading), ['LGU (landing guidance unit)']);
});

test('an acronym that opens something else than the text spells out is reported', () => {
  const read = (more) => buildReferences({ handbook: 'x', parts: [{ slug: 'a', chapter: 1, title: 'A', markdown: '## Introduction\n\nIt shows infrared (IR) light and pilot weather reports (PIREP).\n' }],
    acronyms: { entries: [['IR', 'IFR military training route', 'A route.', true], ['PIREP', 'pilot report', 'A report.', true]], ...more } }).otherMeanings();
  assert.deepEqual(read(), [{ abbr: 'IR', slug: 'a', expansion: 'infrared', opens: 'IFR military training route' }]);
  assert.deepEqual(read({ notDefinitions: { IR: 'infrared' } }), []);
});
