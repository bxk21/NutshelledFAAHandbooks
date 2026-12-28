import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';
import { figureHash, normalize, resolveHash, sectionHash, tableHash } from '../src/lib/nutshell-match.mjs';
import { checkLink, duplicateHeadings } from './check-headings.mjs';
import { buildReferences } from '../src/lib/references.mjs';
import rehypeFaaLinks from '../src/lib/rehype-faa-links.mjs';

const body = (html) => parseHTML(`<!doctype html><html><body>${html}</body></html>`).document.body;

test('heading links match a whole heading before a heading that only contains the text', () => {
  const root = body('<h3>Atmospheric Pressure</h3><p>a</p><h4>Pressure</h4><p>b</p>');
  assert.equal(resolveHash(root, sectionHash('Pressure')).textContent, 'Pressure');
  assert.equal(resolveHash(root, '#Atmospheric').textContent, 'Atmospheric Pressure');
});

test('a section hash keeps only letters and digits, which Nutshell reads without URL-decoding', () => {
  assert.equal(sectionHash('Coefficient of lift (CL)'), '#CoefficientofliftCL');
  assert.equal(sectionHash('Newton’s Basic Laws of Motion'), '#NewtonsBasicLawsofMotion');
});

test('figure 4-1 does not open figure 4-10', () => {
  const root = body(
    '<figure><p><img src="10.webp"><strong>Figure 4-10.</strong> <em>Lift vectors.</em></p></figure>' +
      '<figure><p><img src="1.webp"><strong>Figure 4-1.</strong> <em>Microscopic surface of a wing.</em></p></figure>',
  );
  const found = resolveHash(root, figureHash('4-1', 'Microscopic surface of a wing.'));
  assert.equal(found.querySelector('img').getAttribute('src'), '1.webp');
});

test('a figure opens even when a paragraph above it repeats its caption', () => {
  const root = body('<p>See Figure 5-25. The indicator is called an HSI.</p><figure><p><img src="f.webp"><strong>Figure 5-25.</strong> <em>The indicator is called an HSI.</em></p></figure>');
  const hash = figureHash('5-25', 'The indicator is called an HSI.');
  assert.ok(resolveHash(root, hash).querySelector('img'));
  assert.equal(checkLink(root, hash), null);
});

test('headings that differ only in markup or case count as repeated', () => {
  const root = body('<h3>V<sub>MC</sub></h3><h3>VMC</h3><h3>Lift</h3>');
  assert.deepEqual(duplicateHeadings(root), [['VMC', 2]]);
  assert.equal(normalize('V MC'), 'vmc');
});

test('checkLink accepts exact headings and figures, and names every other outcome', () => {
  const root = body('<h2>Atmospheric Pressure</h2><p>Figure 4-2 shows it.</p><figure><p><img src="f.webp">Figure 4-2. Pressure.</p></figure>');
  assert.equal(checkLink(root, '#AtmosphericPressure'), null);
  assert.match(checkLink(root, '#Pressure'), /only partly/);
  assert.equal(checkLink(root, '#Density'), 'resolves to nothing');
  assert.match(checkLink(root, '#start=figure42'), /without the figure/);
  assert.equal(checkLink(root, figureHash('4-2', 'Pressure.')), null);
});

const GLOSSARY = [
  '## D', '', '### Drag', '', 'A force.', '',
  '## L', '', '### Lift', '', 'A force.', '',
  '### Lift coefficient', '', 'A ratio.', '',
  '## S', '', '### Station', '', 'A weight-and-balance location.', '',
  '### LFT', '', 'See Lift.', '',
].join('\n');

const text = (value) => ({ type: 'text', value });
const el = (tagName, children) => ({ type: 'element', tagName, properties: {}, children });
const words = (node) => node.value ?? node.children.map(words).join('');
const links = (node) =>
  node.type === 'element' && node.tagName === 'a' ? [[node.properties.href, words(node)]] : (node.children ?? []).flatMap(links);

const figure = (n, caption) => `<figure id="figure-${n}"><p><img src="f.webp"><br><strong>Figure ${n}.</strong> <em>${caption}</em></p></figure>`;
const PARTS = [
  { slug: '04-principles-of-flight', chapter: 4, title: 'Principles of Flight', markdown: `## Introduction\n\nIt starts.\n\n${figure('4-2', 'Standard sea level pressure.')}\n` },
  {
    slug: '14-airport-operations', chapter: 14, title: 'Airport Operations',
    markdown: `## Introduction\n\nThe glideslope (GS) leads down.\n\n## Lift on Approach\n\nLift and the ILS.\n\n${figure('14-1', 'A runway.')}\n`,
  },
];
const ACRONYMS = {
  entries: [['GS', 'groundspeed', 'Speed over the ground.'], ['GS', 'glideslope', 'Vertical guidance.'], ['ILS', 'instrument landing system', 'Radio guidance to a runway.']],
  ignore: { words: { places: ['OK'] }, patterns: ['[A-Z]\\d'] },
};
const references = buildReferences({ handbook: 'phak', parts: PARTS, glossary: GLOSSARY, skipTerms: ['Station'], acronyms: ACRONYMS });

function transform(tree, slug = '04-principles-of-flight') {
  rehypeFaaLinks({ references })(tree, { path: `src/content/handbooks/phak/${slug}.md` });
  return links(tree);
}
const page = (...ps) => ({ type: 'root', children: [el('h2', [text('Units')]), ...ps.map((p) => el('p', [text(p)]))] });

test('a term links at its first use in each h2 section, longest form first', () => {
  const tree = {
    type: 'root',
    children: [
      el('h2', [text('Forces')]),
      el('p', [text('Lift coefficient and lift and drag.')]),
      el('h3', [text('More')]),
      el('p', [text('Lift again, drag again.')]),
      el('h2', [text('Next')]),
      el('p', [text('Lift once more.')]),
    ],
  };
  assert.deepEqual(transform(tree), [
    ['/glossary#Liftcoefficient', ':Lift coefficient'],
    ['/glossary#Lift', ':lift'],
    ['/glossary#Drag', ':drag'],
    ['/glossary#Lift', ':Lift'],
  ]);
});

test('skipped terms, headings, existing links and a section about the term itself stay plain', () => {
  const tree = {
    type: 'root',
    children: [
      el('h2', [text('Drag')]),
      el('p', [text('The station sees drag.'), el('a', [text('lift')])]),
      el('h2', [text('Lift and drag')]),
    ],
  };
  assert.deepEqual(transform(tree), [[undefined, 'lift']]);
});

test('a "See X." entry links straight to X, and figure references open the figure', () => {
  const tree = {
    type: 'root',
    children: [
      { type: 'raw', value: '<figure id="figure-4-2"><p><img src="f.webp"><br><strong>Figure 4-2.</strong> <em>Standard sea level pressure.</em></p></figure>' },
      el('h2', [text('Units')]),
      el('p', [text('In LFT terms, see Figure 4-2 and Figure 4-9.')]),
    ],
  };
  assert.deepEqual(transform(tree), [
    ['/glossary#Lift', ':LFT'],
    [figureHash('4-2', 'Standard sea level pressure.'), ':Figure 4-2'],
  ]);
});

test('a figure in another chapter, and each figure in a list, opens', () => {
  assert.deepEqual(transform(page('See Figures 4-2 and 14-1.')), [
    [figureHash('4-2', 'Standard sea level pressure.'), ':Figures 4-2'],
    [`/phak/14-airport-operations${figureHash('14-1', 'A runway.')}`, ':14-1'],
  ]);
});

test('"Chapter 14" links to that chapter, but not when it is another book’s', () => {
  assert.deepEqual(transform(page('Read Chapter 14, Airport Operations, first.')), [['/phak/14-airport-operations#Introduction', ':Chapter 14, Airport Operations']]);
  assert.deepEqual(transform(page('Read Chapter 14, “Air Traffic Control,” of the AIM, or Chapter 14 of the AIM.')), []);
});

test('a chapter or figure of another FAA document does not open this handbook’s', () => {
  assert.deepEqual(transform(page(
    'See AC 150/5300-13, Airport Design, Chapter 14.', 'Use Figure 4-2 in AC 150/5300-13.', 'It is found in the AIM, Chapter 14.', 'Read FAA-H-8083-3, Chapter 14, Airport Operations.',
  )), []);
  // The document named in the sentence before is not the one meant.
  assert.equal(transform(page('Read the AIM. Then see Figure 4-2.')).length, 1);
});

test('appendices, and what is numbered with their letters, open', () => {
  const table = '**Table C-1.** *Kinds of sign*';
  const refs = buildReferences({
    handbook: 'phak', glossary: GLOSSARY,
    acronyms: ACRONYMS,
    parts: [
      ...PARTS,
      { slug: 'appendix-a', kind: 'appendix', appendix: 'A', title: 'Clearance Shorthand', markdown: 'Any shorthand will do.\n\n| Phrase | Shorthand |\n| --- | --- |\n| Above | ABV |\n' },
      { slug: 'appendix-b', kind: 'appendix', appendix: 'B', title: 'Acronyms and Abbreviations', markdown: '- **XYZ**—nothing\n' },
      { slug: 'appendix-c', kind: 'appendix', appendix: 'C', title: 'Airport Signs', markdown: `## C.1 Signs\n\nThey tell.\n\n${table}\n\n| A | B |\n| --- | --- |\n| x | y |\n\n${figure('C-2', 'A sign.')}\n` },
    ],
  });
  const open = (words, slug = '04-principles-of-flight') => {
    const tree = page(words);
    rehypeFaaLinks({ references: refs })(tree, { path: `src/content/handbooks/phak/${slug}.md` });
    return links(tree);
  };
  assert.deepEqual(open('See Appendix C of this publication, or Appendix A, Clearance Shorthand, for more.'), [
    [`/phak/appendix-c${sectionHash('C.1 Signs')}`, ':Appendix C'],
    [`/phak/appendix-a${sectionHash('Appendix A: Clearance Shorthand')}`, ':Appendix A, Clearance Shorthand'],
  ]);
  assert.deepEqual(open('See Figure C-2, Table C-1 and Section C.1.'), [
    [`/phak/appendix-c${figureHash('C-2', 'A sign.')}`, ':Figure C-2'],
    [`/phak/appendix-c${tableHash('Table C-1. Kinds of sign', 2)}`, ':Table C-1'],
    [`/phak/appendix-c${sectionHash('C.1 Signs')}`, ':Section C.1'],
  ]);
  assert.deepEqual(open('See Appendix A to part 91, Appendix D, and Appendix C, Other Things.'), []);
  assert.deepEqual(open('Lift and drag.', 'appendix-b'), [], 'a list of abbreviations explains itself');
  assert.deepEqual(refs.unexplained(), [], 'so does a table of shorthand');
});

test('a term with a rule links only where the rule lets it', () => {
  const refs = buildReferences({
    handbook: 'phak', parts: PARTS, glossary: GLOSSARY,
    termRules: { Drag: { chapters: [14] }, Lift: { unless: 'to ‹lift' }, Station: { when: 'weight' } },
  });
  const found = (text, slug = '04-principles-of-flight') => refs.matchTerms(text, slug).map((t) => t.href);
  assert.deepEqual(found('Drag.'), []);
  assert.deepEqual(found('Drag.', '14-airport-operations'), ['/glossary#Drag']);
  assert.deepEqual(found('Begin to lift the nose.'), []);
  assert.deepEqual(found('The lift grows.'), ['/glossary#Lift']);
  assert.deepEqual(found('Weight at a station.'), ['/glossary#Station']);
  assert.deepEqual(found('A radio station.'), []);
  assert.deepEqual(buildReferences({ handbook: 'phak', parts: PARTS, glossary: GLOSSARY, skipTerms: ['Drga'] }).unknownTerms, ['Drga']);
});

test('the words around an acronym can decide which meaning it opens', () => {
  const acronyms = { ...ACRONYMS, contexts: { GS: { glideslope: 'LOC and ‹' } } };
  const refs = buildReferences({ handbook: 'phak', parts: PARTS, glossary: GLOSSARY, acronyms });
  const opens = (text) => refs.acronymsIn(text, '04-principles-of-flight').at(-1).to.href;
  assert.equal(opens('Fly the LOC and GS.'), '/acronyms#GSglideslope');
  assert.equal(opens('Compute the GS.'), '/acronyms#GSgroundspeed');
});

test('a second handbook’s glossary comes before an entry inherited from the first', () => {
  const refs = buildReferences({
    handbook: 'ifh', parts: [{ slug: '01-intro', chapter: 1, title: 'Intro', markdown: '## Introduction\n\nThe LOC.\n' }],
    glossary: '### Localizer (LOC)\n\nThe course part of an ILS.\n',
    acronyms: { entries: [['LOC', 'loss of control', 'Bad.', true]] },
  });
  assert.equal(refs.acronym('LOC', '01-intro').href, '/glossary#LocalizerLOC');
});

test('an acronym opens the meaning its own chapter spells out, and the usual one elsewhere', () => {
  assert.deepEqual(transform(page('Check the GS.')), [['/acronyms#GSgroundspeed', ':GS']]);
  assert.deepEqual(transform(page('Check the GS.'), '14-airport-operations'), [['/acronyms#GSglideslope', ':GS']]);
});

test('coded weather reports, places and codes are not linked', () => {
  assert.deepEqual(transform(page('METAR KGGG 161753Z AUTO ILS', 'Go to OK by A1.')), []);
});

test('a glossary entry links other entries but not itself, and ends with where to read more in each handbook', () => {
  const afh = buildReferences({
    handbook: 'afh', glossary: '### Lift\n\nWhat holds an airplane up.\n',
    parts: [{ slug: '02-lift', chapter: 2, title: 'Lift', markdown: '## Lift and V<sub>X</sub>\n\nMore lift.\n\n## Flaps\n\nLift, lift.\n\nLift.\n' }],
  });
  const read = (from) => {
    const tree = { type: 'root', children: [el('h3', [text('Lift')]), { type: 'raw', value: `<!--from ${from}-->` }, el('p', [text('Lift opposes drag.')])] };
    rehypeFaaLinks({ books: [references, afh] })(tree, { path: 'src/content/shared/glossary.md' });
    assert.ok(!tree.children.some((n) => n.type === 'raw'), 'the marker is gone');
    return [links(tree), words(tree)];
  };
  const more = [['/phak/14-airport-operations#LiftonApproach', ':Lift on Approach'], ['/afh/02-lift#LiftandVX', ':Lift and VX']];
  assert.deepEqual(read('phak afh')[0], [['#Drag', ':drag'], ...more]);
  assert.deepEqual(read('afh')[0], more, 'a definition links the words its own handbook links');
  assert.match(read('phak')[1], /\(PHAK Ch\. 14\).*\(AFH Ch\. 2\)$/);
});

test('"Figure 5-1" opens the first of 5-1A and 5-1B, and "Figure 4-2A" opens the undivided 4-2', () => {
  const refs = buildReferences({
    handbook: 'afh',
    parts: [{ slug: '05-stalls', chapter: 5, title: 'Stalls', markdown: `## Introduction\n\n${figure('5-1A', 'One.')}\n\n${figure('5-1B', 'Two.')}\n\n${figure('4-2', 'Whole.')}\n` }],
  });
  const tree = page('See Figure 5-1, Figure 5-1B and Figure 4-2A.');
  rehypeFaaLinks({ references: refs })(tree, { path: 'src/content/handbooks/afh/05-stalls.md' });
  assert.deepEqual(links(tree), [
    [figureHash('5-1A', 'One.'), ':Figure 5-1'],
    [figureHash('5-1B', 'Two.'), ':Figure 5-1B'],
    [figureHash('4-2', 'Whole.'), ':Figure 4-2A'],
  ]);
});

test('a second handbook links an acronym its ignore list would hide, when the first explains it', () => {
  const refs = buildReferences({ handbook: 'afh', parts: [{ slug: '01-intro', chapter: 1, title: 'Intro', markdown: '## Introduction\n\nThe ILS at KILS.\n' }], base: references, acronyms: { ignore: { patterns: ['[KI][A-Z]{2,3}'] } } });
  assert.equal(refs.acronym('ILS', '01-intro')?.href, '/acronyms#ILSinstrumentlandingsystem');
  assert.equal(refs.acronym('KILS', '01-intro'), null);
});

test('a second handbook opens the first one’s explanation, unless it means something else by the letters', () => {
  const chapter = (markdown) => [{ slug: '01-intro', chapter: 1, title: 'Intro', markdown: `## Introduction\n\n${markdown}\n` }];
  const refs = buildReferences({ handbook: 'afh', parts: chapter('Tune the ILS with the global sensor (GS). Hold VSO.'), base: references, acronyms: { entries: [['V_S0', 'stall speed', 'Slowest.']], misprints: { VSO: 'V_S0' } } });
  assert.equal(refs.acronym('ILS', '01-intro').href, '/acronyms#ILSinstrumentlandingsystem');
  assert.match(refs.acronym('GS', '01-intro').href, /^\/acronyms#GSglobalsensor/);
  assert.match(refs.acronym('VSO', '01-intro').href, /^\/acronyms#VS0/);
});
