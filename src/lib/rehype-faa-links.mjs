// Build-time links that turn the handbook text into Nutshell expandables:
// 1. "Figure 4-3" in the text opens that figure in place.
// 2. The first use of each glossary term in a top-level (h2) section opens its
//    definition, unless sources/glossary-links/ lists the term as skipped.
// The Markdown under src/content stays the FAA's text; links are generated
// here so they follow when the glossary or a chapter changes.
import { readFileSync } from 'node:fs';
import { figureHash, normalize, sectionHash } from './nutshell-match.mjs';

const GLOSSARY = new URL('../content/handbooks/phak/glossary.md', import.meta.url);
const SKIP = new URL('../../sources/glossary-links/phak.json', import.meta.url);
const GLOSSARY_PATH = '/phak/glossary';
const FIGURE_RE = /\bFigure (\d+-\d+)\b/g;

function plainText(markdown) {
  return markdown.replace(/<[^>]+>/g, '').replace(/\\(.)/g, '$1').trim();
}

/** Glossary terms and the text forms that should link to each. */
export function loadGlossary(
  markdown = readFileSync(GLOSSARY, 'utf8'),
  skip = new Set(Object.keys(JSON.parse(readFileSync(SKIP, 'utf8')).skip)),
) {
  const entries = [];
  const blocks = markdown.split(/^### /m).slice(1);
  for (const block of blocks) {
    const [headingLine, ...rest] = block.split('\n');
    const term = plainText(headingLine);
    const definition = rest.join('\n').split(/\n#{1,3} /)[0].trim();
    entries.push({ term, definition });
  }
  const byNormal = new Map(entries.map((e) => [normalize(e.term), e]));
  const forms = [];
  for (const e of entries) {
    // "See air data computer." entries link straight to the entry they name.
    const see = e.definition.match(/^See ([^.]+)\.$/);
    const target = (see && byNormal.get(normalize(see[1]))) || e;
    if (skip.has(e.term) || skip.has(target.term)) continue;
    const base = e.term.replace(/\s*\([^)]*\)\s*$/, '');
    const abbrev = e.term.match(/\(([A-Z][A-Z0-9/–-]{2,})\)$/)?.[1];
    for (const text of new Set([e.term, base])) {
      if (text.length >= 4 && /[a-z]/.test(text)) forms.push({ text, caseSensitive: false, target: target.term });
    }
    if (abbrev) forms.push({ text: abbrev, caseSensitive: true, target: target.term });
    if (/^[A-Z][A-Z0-9]{2,}$/.test(e.term)) forms.push({ text: e.term, caseSensitive: true, target: target.term });
  }
  forms.sort((a, b) => b.text.length - a.text.length);
  return forms;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function buildMatcher(forms) {
  const byLower = new Map();
  for (const f of forms) {
    const key = f.caseSensitive ? f.text : f.text.toLowerCase();
    if (!byLower.has(key)) byLower.set(key, f);
  }
  const pattern = forms.map((f) => escapeRe(f.text)).join('|');
  const re = new RegExp(`(?<![\\w-])(${pattern})(?![\\w-])`, 'gi');
  return (text) => {
    const hits = [];
    for (const m of text.matchAll(re)) {
      const f = byLower.get(m[1]) ?? byLower.get(m[1].toLowerCase());
      if (!f || (f.caseSensitive && f.text !== m[1])) continue;
      hits.push({ index: m.index, length: m[1].length, text: m[1], form: f });
    }
    return hits;
  };
}

const link = (href, text) => ({
  type: 'element',
  tagName: 'a',
  properties: { href, className: ['xref'] },
  children: [{ type: 'text', value: `:${text}` }],
});

/** Splits text nodes under `node` with `makeLinks`, skipping links, figures and headings. */
function rewriteText(node, makeLinks) {
  if (!node.children) return;
  const out = [];
  for (const child of node.children) {
    if (child.type === 'text') {
      out.push(...makeLinks(child.value));
    } else {
      if (child.type === 'element' && !['a', 'figure', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'code'].includes(child.tagName)) {
        rewriteText(child, makeLinks);
      }
      out.push(child);
    }
  }
  node.children = out;
}

function splitWithLinks(value, hits) {
  const parts = [];
  let at = 0;
  for (const h of hits) {
    if (h.index > at) parts.push({ type: 'text', value: value.slice(at, h.index) });
    parts.push(h.node);
    at = h.index + h.length;
  }
  if (at < value.length) parts.push({ type: 'text', value: value.slice(at) });
  return parts;
}

export default function rehypeFaaLinks(options = {}) {
  const forms = options.glossaryForms ?? loadGlossary();
  const matchTerms = buildMatcher(forms);

  return (tree, file) => {
    const isGlossary = /glossary\.md$/.test(file.path ?? file.history?.[0] ?? '');

    // Figures are raw HTML blocks written by the converter.
    const captions = new Map();
    for (const node of tree.children) {
      if (node.type !== 'raw') continue;
      const m = node.value.match(/<figure id="figure-(\d+-\d+)"[\s\S]*?<em>([\s\S]*?)<\/em>/);
      if (m) captions.set(m[1], m[2].replace(/&amp;/g, '&'));
    }

    let sectionHeading = '';
    let used = new Set();
    for (const node of tree.children) {
      if (node.type !== 'element') continue;
      if (/^h[1-6]$/.test(node.tagName)) {
        sectionHeading = normalize(textOf(node));
        if (/^h[12]$/.test(node.tagName)) used = new Set();
        continue;
      }
      if (!['p', 'ul', 'ol', 'blockquote'].includes(node.tagName)) continue;

      rewriteText(node, (value) => {
        const hits = [];
        for (const m of value.matchAll(FIGURE_RE)) {
          if (!captions.has(m[1])) continue;
          hits.push({ index: m.index, length: m[0].length, node: link(figureHash(m[1], captions.get(m[1])), m[0]) });
        }
        if (!isGlossary) {
          for (const h of matchTerms(value)) {
            const target = h.form.target;
            if (used.has(target) || normalize(target) === sectionHeading) continue;
            if (hits.some((f) => h.index < f.index + f.length && f.index < h.index + h.length)) continue;
            used.add(target);
            hits.push({ index: h.index, length: h.length, node: link(`${GLOSSARY_PATH}${sectionHash(target)}`, h.text) });
          }
        }
        hits.sort((a, b) => a.index - b.index);
        return splitWithLinks(value, hits);
      });
    }
  };
}

function textOf(node) {
  if (node.type === 'text') return node.value;
  if (node.type === 'raw') return node.value.replace(/<[^>]+>/g, '');
  return (node.children ?? []).map(textOf).join('');
}
