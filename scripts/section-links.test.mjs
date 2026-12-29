import assert from 'node:assert/strict';
import { test } from 'node:test';
import rehypeSectionLinks from '../src/lib/rehype-section-links.mjs';

const el = (tagName, properties, ...children) => ({ type: 'element', tagName, properties, children });
const text = (value) => ({ type: 'text', value });

test('a heading becomes a link to itself, with its words and markup unchanged', () => {
  const words = [text('Derivation of V'), el('sub', {}, text('MC'))];
  const tree = { type: 'root', children: [text('\n'), el('h3', { id: 'derivation-of-vmc' }, ...words), el('p', {}, text('Text.'))] };
  rehypeSectionLinks()(tree);
  assert.deepEqual(tree.children[1].children, [el('a', { href: '#derivation-of-vmc' }, ...words)]);
  assert.deepEqual(tree.children[2], el('p', {}, text('Text.')));
});

test('a heading that holds a link, or has no id, is left as it is', () => {
  const tree = { type: 'root', children: [el('h2', { id: 'x' }, el('a', { href: '/x' }, text('X'))), el('h2', {}, text('Y'))] };
  const before = structuredClone(tree);
  rehypeSectionLinks()(tree);
  assert.deepEqual(tree, before);
});
