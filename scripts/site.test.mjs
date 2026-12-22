import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';
import { figureHash, normalize, resolveHash, sectionHash } from '../src/lib/nutshell-match.mjs';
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
const links = (node) =>
  node.type === 'element' && node.tagName === 'a' ? [[node.properties.href, node.children[0].value]] : (node.children ?? []).flatMap(links);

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
    ['/phak/glossary#Liftcoefficient', ':Lift coefficient'],
    ['/phak/glossary#Lift', ':lift'],
    ['/phak/glossary#Drag', ':drag'],
    ['/phak/glossary#Lift', ':Lift'],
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
    ['/phak/glossary#Lift', ':LFT'],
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

test('an acronym opens the meaning its own chapter spells out, and the usual one elsewhere', () => {
  assert.deepEqual(transform(page('Check the GS.')), [['/phak/acronyms#GSgroundspeed', ':GS']]);
  assert.deepEqual(transform(page('Check the GS.'), '14-airport-operations'), [['/phak/acronyms#GSglideslope', ':GS']]);
});

test('coded weather reports, places and codes are not linked', () => {
  assert.deepEqual(transform(page('METAR KGGG 161753Z AUTO ILS', 'Go to OK by A1.')), []);
});

test('a glossary entry links other entries but not itself, and ends with where to read more', () => {
  const tree = { type: 'root', children: [el('h3', [text('Lift')]), el('p', [text('Lift opposes drag.')])] };
  assert.deepEqual(transform(tree, 'glossary'), [['#Drag', ':drag'], ['/phak/14-airport-operations#LiftonApproach', ':Lift on Approach']]);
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
  assert.equal(refs.acronym('ILS', '01-intro')?.href, '/phak/acronyms#ILSinstrumentlandingsystem');
  assert.equal(refs.acronym('KILS', '01-intro'), null);
});

test('a second handbook opens the first one’s explanation, unless it means something else by the letters', () => {
  const chapter = (markdown) => [{ slug: '01-intro', chapter: 1, title: 'Intro', markdown: `## Introduction\n\n${markdown}\n` }];
  const refs = buildReferences({ handbook: 'afh', parts: chapter('Tune the ILS with the global sensor (GS). Hold VSO.'), base: references, acronyms: { entries: [['V_S0', 'stall speed', 'Slowest.']], misprints: { VSO: 'V_S0' } } });
  assert.equal(refs.acronym('ILS', '01-intro').href, '/phak/acronyms#ILSinstrumentlandingsystem');
  assert.match(refs.acronym('GS', '01-intro').href, /^\/afh\/acronyms#GSglobalsensor/);
  assert.match(refs.acronym('VSO', '01-intro').href, /^\/afh\/acronyms#VS0/);
  assert.deepEqual(refs.acronymPage().borrowed.map((b) => b.abbr), ['ILS']);
});
