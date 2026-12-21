import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';
import { figureHash, normalize, resolveHash, sectionHash } from '../src/lib/nutshell-match.mjs';
import { checkLink, duplicateHeadings } from './check-headings.mjs';
import rehypeFaaLinks, { loadGlossary } from '../src/lib/rehype-faa-links.mjs';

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

function transform(tree) {
  const forms = loadGlossary(GLOSSARY, new Set(['Station']));
  rehypeFaaLinks({ glossaryForms: forms })(tree, { path: 'src/content/handbooks/phak/04-principles-of-flight.md' });
  return links(tree);
}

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
