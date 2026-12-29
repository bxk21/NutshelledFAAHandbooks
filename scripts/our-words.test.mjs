// This site's own words are marked with <ins> wherever they stand in or beside the FAA's: docs/our-words.md.
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildReferences } from '../src/lib/references.mjs';
import rehypeFaaLinks from '../src/lib/rehype-faa-links.mjs';

const root = new URL('../', import.meta.url).pathname;

/** What a reader sees, without this site's words. */
const official = (text) => text.replace(/<ins>.*?<\/ins>/gs, '');
/** Letters and digits on the page, whatever their case, order and typeface: the converter hands over a formula in pieces. */
const characters = (text) => [...text.replace(/ ?alt="[^"]*"|<[a-z/][^>]*>/g, '').normalize('NFKC').toLowerCase().matchAll(/[\p{L}\p{N}]/gu)].map(([c]) => c);

/** The characters `replace` has more of than `find`. */
function added({ find, replace }) {
  const left = characters(find);
  return characters(official(replace)).filter((c) => {
    const at = left.indexOf(c);
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  }).join('');
}

/** Whether the letters are the same and only a subscript was put in. */
const addsSubscript = ({ find, replace }) =>
  characters(find).join('') === characters(replace).join('') && /<sub>/.test(official(replace)) && official(replace).split('<sub>').length > find.split('<sub>').length;

test('a hand fix marks what it adds to the FAA’s text', () => {
  const unmarked = [];
  for (const file of globSync('sources/fixes/*/*.json', { cwd: root })) {
    for (const fix of JSON.parse(readFileSync(root + file, 'utf8'))) {
      if (!fix.official && (added(fix) || addsSubscript(fix))) unmarked.push(`${file}: ${fix.why}: adds "${added(fix) || 'a subscript'}"`);
    }
  }
  assert.deepEqual(unmarked, []);
});

test('the check sees added words and subscripts, and lets a new layout pass', () => {
  assert.equal(added({ find: 'Lift', replace: '| Sum |\n| --- |\n| Lift |' }), 'sum');
  assert.equal(added({ find: 'Lift', replace: '| <ins>Sum</ins> |\n| --- |\n| Lift |' }), '');
  assert.equal(added({ find: '2 V R = 11', replace: 'R = V<sup>2</sup> ÷ 11' }), '');
  assert.equal(addsSubscript({ find: 'at VNE.', replace: 'at V<sub>NE</sub>.' }), true);
  assert.equal(addsSubscript({ find: 'at VNE.', replace: 'at <ins>V<sub>NE</sub></ins>.' }), false);
});

test('every heading the converter tells apart from an earlier one is marked where it does so', () => {
  const unmarked = [];
  for (const file of globSync('src/content/handbooks/*/*.md', { cwd: root })) {
    if (file.endsWith('glossary.md')) continue; // its headings are the FAA's, "Thrust (aerodynamic force)" included
    const seen = new Set();
    for (const [, heading] of readFileSync(root + file, 'utf8').matchAll(/^#{2,6} (.+)$/gm)) {
      const [, first] = heading.match(/^(.+?) \((?:\d|.*\))$/) ?? [];
      if (first && seen.has(first) && !heading.includes('<ins>')) unmarked.push(`${file}: ${heading}`);
      seen.add(official(heading).trim());
    }
  }
  assert.deepEqual(unmarked, []);
});

test('no heading is boxed whole: only what the FAA did not print in it is', () => {
  const whole = globSync('src/content/handbooks/*/*.md', { cwd: root }).flatMap((file) => readFileSync(root + file, 'utf8').match(/^#{2,6} <ins>[^<]*(<sub>[^<]*<\/sub>)?<\/ins>$/gm) ?? []);
  assert.deepEqual(whole, []);
});

const text = (value) => ({ type: 'text', value });
const raw = (value) => ({ type: 'raw', value });
const el = (tagName, ...children) => ({ type: 'element', tagName, properties: {}, children });
const html = (node) => node.value ?? (node.tagName ? `<${node.tagName}>${node.children.map(html).join('')}</${node.tagName}>` : node.children.map(html).join(''));

const references = buildReferences({
  handbook: 'phak',
  parts: [{ slug: '05-lift', chapter: 5, title: 'Lift', markdown: '## Lift\n\nLift, and V<sub>X</sub>.\n' }],
  glossary: '### Lift\n\nA force.\n\n### Drag\n\nA force.\n\n### V<sub>X</sub>\n\nA climb speed.\n',
});

test('a corrected symbol is boxed inside its link, and other boxed words are not linked', () => {
  const tree = { type: 'root', children: [el('p', text('At '), raw('<ins>'), text('V'), raw('<sub>'), text('X'), raw('</sub>'), raw('</ins>'), text(', '), raw('<ins>'), text('drag'), raw('</ins>'), text(' and drag.'))] };
  rehypeFaaLinks({ references })(tree, { path: 'src/content/handbooks/phak/06-climbs.md' });
  assert.equal(html(tree), '<p>At <a><span>:</span><ins>V<sub>X</sub></ins></a>, <ins>drag</ins> and <a><span>:</span>drag</a>.</p>');
});

test('"Read more" shares the box of the note before it, or gets its own', () => {
  const read = (...note) => {
    const tree = { type: 'root', children: [el('h3', text('Lift')), raw('<!--from phak-->'), el('p', text('A force.')), text('\n'), ...note] };
    rehypeFaaLinks({ books: [references] })(tree, { path: 'src/content/shared/glossary.md' });
    return html(tree).replace(/<p>Read more.*?<\/p>/, '<p>Read more</p>').replace(/\n/g, '');
  };
  assert.equal(read(), '<h3>Lift</h3><p>A force.</p><ins><p>Read more</p></ins>');
  assert.equal(read(raw('<ins>'), text('\n'), el('p', text('Ours.')), text('\n'), raw('</ins>')), '<h3>Lift</h3><p>A force.</p><ins><p>Ours.</p><p>Read more</p></ins>');
});
