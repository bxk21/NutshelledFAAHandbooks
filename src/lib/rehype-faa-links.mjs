// Build-time links that turn the handbook text into Nutshell expandables:
// 1. "Figure 4-3" opens that figure in place, in this chapter or another.
//    So do "Table 24-3" and, where headings are numbered, "Section 26.5.1".
// 2. "Chapter 5, Aerodynamics of Flight" opens that chapter's introduction.
// 3. The first use of each glossary term or acronym in a top-level (h2)
//    section opens its explanation.
// 4. Glossary and acronym entries link each other the same way, and end with
//    the chapter sections that say most about them.
// The Markdown under src/content stays the FAA's text; links are generated
// here so they follow when the glossary or a chapter changes.
import handbooks from '../../sources/handbooks.json' with { type: 'json' };
import { isCoded } from './acronyms.mjs';
import { normalize, sectionHash } from './nutshell-match.mjs';
import { LABEL, NUMBER_RE, SECTION } from './parts.mjs';
import { loadReferences } from './references.mjs';
import { FROM_RE, LETTERS_RE, SEE_RE } from './shared-lists.mjs';
import { pieces } from './subscript.mjs';

/** "Figure 10-6", or a list: "Figures 10-6, 10-7 and 10-8". */
const listOf = (word, number) => new RegExp(String.raw`\b${word}s? ${number}\b(?:(?:,? and |,? or |, | through | to )${number}\b)*`, 'g');
const FIGURES_RE = listOf('Figure', `${LABEL}[A-Z]?`);
const TABLES_RE = listOf('Table', LABEL);
const SECTIONS_RE = listOf('Section', SECTION);
const CHAPTER_RE = /\bChapter (\d+)(?:, [“"]?([A-Z][^.,;:)”"]*))?/g;
const TABLE_CAPTION_RE = new RegExp(`^Table ${LABEL}\\.`);
const APPENDIX_RE = /\bAppendix ([A-Z])\b(?!-)(?:, [“"]?([A-Z][^.,;:)”"]*))?/g;

/** `text` may hold subscripts as V_X. */
const link = (href, text) => ({
  type: 'element',
  tagName: 'a',
  properties: { href, className: ['xref'] },
  // Nutshell expands links that start with a colon; without scripts it is only noise (Base.astro hides it).
  children: [
    { type: 'element', tagName: 'span', properties: { className: ['colon'] }, children: [{ type: 'text', value: ':' }] },
    ...pieces(text).map(([value, isSub]) => (isSub ? subscript(value) : { type: 'text', value })),
  ],
});

const subscript = (value) => ({ type: 'element', tagName: 'sub', properties: {}, children: [{ type: 'text', value }] });

// "AC 150/5300-13, Airport Design, Chapter 3" and "Figure 3-1 in AC 150/5300-13" are another document's.
const OTHER = String.raw`(?:\bAC (?:No\. )?\d[\w/.-]*|\bAIM\b|Aeronautical Information Manual|FAA-[A-Z]+-[\w-]+|Advisory Circular)`;
const OTHER_BEFORE = new RegExp(`${OTHER}[^.;]{0,60}$`);
const OTHER_AFTER = new RegExp(`^[^.;]{0,40}?\\b(?:in|of) (?:the )?(?:FAA |current )?${OTHER}`);
const elsewhere = (value, m) => OTHER_BEFORE.test(value.slice(0, m.index)) || OTHER_AFTER.test(value.slice(m.index + m[0].length));

const isTag = (node, tag) => node?.type === 'raw' && node.value.trim() === tag;

/**
 * Splits text nodes under `node` with `makeLinks`, skipping links, figures and headings, and
 * this site's words inside a sentence: a bubble would open inside the box around them.
 */
function rewriteText(node, makeLinks) {
  if (!node.children) return;
  const out = [];
  let inBox = false;
  for (const child of node.children) {
    if (isTag(child, '<ins>') || isTag(child, '</ins>')) inBox = child.value.trim() === '<ins>';
    if (child.type === 'text' && !inBox) {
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

/** Links "V<sub>NE</sub>": Markdown leaves the tags as raw nodes between text nodes. */
function linkSubscripts(node, find) {
  const kids = node.children ?? [];
  for (let i = 0; i < kids.length; i++) {
    if (kids[i].type === 'element' && kids[i].tagName !== 'a') linkSubscripts(kids[i], find);
    const [text, open, sub, close] = kids.slice(i, i + 4);
    if (text.type !== 'text' || open?.value !== '<sub>' || sub?.type !== 'text' || close?.value !== '</sub>') continue;
    const base = text.value.match(/(?<![A-Za-z])[A-Z]{1,2}(?:\/[A-Z])?$/)?.[0];
    const href = base && find(base, sub.value);
    if (!href) continue;
    text.value = text.value.slice(0, -base.length);
    const to = link(href, `${base}_${sub.value}`);
    kids.splice(i + 1, 3, to);
    if (text.value || !isTag(kids[i - 1], '<ins>') || !isTag(kids[i + 2], '</ins>')) continue;
    // A symbol this site corrected: the link goes around the box, so that its bubble opens outside it.
    const [colon, ...symbol] = to.children;
    to.children = [colon, { type: 'element', tagName: 'ins', properties: {}, children: symbol }];
    kids.splice(i - 1, 4, text, to);
  }
}

function splitWithLinks(value, hits) {
  const parts = [];
  let at = 0;
  for (const h of hits) {
    if (h.index > at) parts.push({ type: 'text', value: value.slice(at, h.index) });
    parts.push(link(h.href, h.text));
    at = h.index + h.length;
  }
  if (at < value.length) parts.push({ type: 'text', value: value.slice(at) });
  return parts;
}

/** Links to figures and chapters, wherever they are in the handbook. */
function crossReferences(value, slug, refs) {
  const hits = [];
  /** One link for each number in "Figures 10-6, 10-7 and 10-8"; the first takes the word before it. */
  const link = (re, numberRe, find) => {
    for (const m of value.matchAll(re)) {
      if (elsewhere(value, m)) continue;
      for (const [i, n] of [...m[0].matchAll(numberRe)].entries()) {
        const href = find(n[0]);
        if (!href) continue;
        const start = i === 0 ? 0 : n.index;
        const text = m[0].slice(start, n.index + n[0].length);
        hits.push({ index: m.index + start, length: text.length, text, href });
      }
    }
  };
  const at = (to) => to && `${to.slug === slug ? '' : `/${refs.handbook}/${to.slug}`}${to.hash}`;
  link(FIGURES_RE, new RegExp(`${LABEL}[A-Z]?`, 'g'), (n) => at(refs.figures.get(n) ?? refs.figures.get(n.replace(/[A-Z]$/, ''))));
  link(TABLES_RE, new RegExp(LABEL, 'g'), (n) => at(refs.tables.get(n)));
  link(SECTIONS_RE, new RegExp(SECTION, 'g'), (n) => {
    const to = refs.numbered.get(n);
    return to && (to.slug === slug ? to.href.slice(to.href.indexOf('#')) : to.href);
  });
  for (const m of value.matchAll(CHAPTER_RE)) {
    const chapter = refs.chapters.get(Number(m[1]));
    if (!chapter || chapter.slug === slug || elsewhere(value, m)) continue;
    const title = chapter.title.replace(/, Section I\b.*$/, '');
    const named = m[2] && normalize(m[2]).startsWith(normalize(title));
    // "Chapter 4, “Air Traffic Control,” of the AIM" is another book's chapter.
    if (!named && (m[2] || /^[,”"]? of (the|FAA|AC)\b/.test(value.slice(m.index + m[0].length)))) continue;
    const text = named ? value.slice(m.index, m.index + m[0].length - (m[2].length - title.length)) : `Chapter ${m[1]}`;
    const intro = refs.sections.find((s) => s.slug === chapter.slug);
    if (intro) hits.push({ index: m.index, length: text.length, text, href: intro.href });
  }
  for (const m of value.matchAll(APPENDIX_RE)) {
    const appendix = refs.appendices.get(m[1]);
    // "Appendix D to part 91" is the regulation's.
    if (!appendix || appendix.slug === slug || elsewhere(value, m) || /^,? (?:to|of) (?!this )/.test(value.slice(m.index + 10))) continue;
    const named = m[2] && normalize(m[2]).startsWith(normalize(appendix.title));
    if (m[2] && !named) continue;
    const text = named ? value.slice(m.index, m.index + m[0].length - (m[2].length - appendix.title.length)) : `Appendix ${m[1]}`;
    hits.push({ index: m.index, length: text.length, text, href: appendix.href });
  }
  return hits;
}

/**
 * Up to `max` sections about an entry: the best one of each handbook, then the
 * second ones. Where a heading names the entry, sections that only mention it are left out.
 */
function sectionsAbout({ href, names }, books, max = 4) {
  const all = books.map((refs) => refs.related(href, names).map((s) => ({ ...s, handbook: refs.handbook })));
  const anyNamed = all.flat().some((s) => s.named);
  const found = all.map((sections) => sections.filter((s) => s.named || !anyNamed));
  const inTurn = [0, 1, 2].flatMap((i) => found.flatMap((sections) => sections[i] ?? [])).slice(0, max);
  return books.flatMap((refs) => inTurn.filter((s) => s.handbook === refs.handbook));
}

/** "Read more: Lift (PHAK Ch. 5); …" for one glossary or acronym entry. */
function readMore(sections) {
  const children = [{ type: 'text', value: 'Read more: ' }];
  sections.forEach((s, i) => {
    if (i) children.push({ type: 'text', value: '; ' });
    const part = s.appendix ? `App. ${s.appendix}` : `Ch. ${s.chapter}`;
    children.push(link(s.href, s.marked), { type: 'text', value: ` (${s.handbook.toUpperCase()} ${part})` });
  });
  return { type: 'element', tagName: 'p', properties: { className: ['read-more'], 'data-pagefind-ignore': '' }, children };
}

/** Adds a paragraph of this site's words, in the box that ends `out` if there is one (docs/our-words.md). */
function addOurs(out, paragraph) {
  const last = out.findLastIndex((n) => n.type !== 'text' || n.value.trim());
  if (isTag(out[last], '</ins>')) out.splice(last, 0, paragraph);
  else out.push({ type: 'element', tagName: 'ins', properties: {}, children: [paragraph] });
}

/** The directory of the pages all the handbooks share (scripts/build-lists.mjs). */
const SHARED = 'shared';
const HANDBOOKS = Object.keys(handbooks);

export default function rehypeFaaLinks(options = {}) {
  return (tree, file) => {
    const path = file.path ?? file.history?.[0] ?? '';
    const [, handbook, slug] = path.match(/([^/]+)\/([^/]+)\.md$/) ?? [];
    if (!handbook) return;
    // On the glossary and the acronym page every h3 is an entry, read on its own, and
    // each definition is linked the way the handbook it comes from links its text.
    const isEntries = handbook === SHARED;
    const page = isEntries ? `/${slug}` : `/${handbook}/${slug}`;
    const books = isEntries ? (options.books ?? HANDBOOKS.map(loadReferences)) : [options.references ?? loadReferences(handbook)];
    let [refs] = books;
    const isGlossary = isEntries || slug === 'glossary';
    const isList = !isEntries && refs.lists?.has(slug); // abbreviations that explain themselves

    let self = null; // the entry being read, which must not link to itself
    let sectionHeading = '';
    let used = new Set();
    const out = [];
    const closeEntry = () => {
      if (!self) return;
      const about = sectionsAbout(self, books);
      if (about.length) addOurs(out, readMore(about));
      self = null;
    };

    for (const node of tree.children) {
      const from = isEntries && node.type === 'raw' && node.value.trim().match(FROM_RE)?.[1].split(' ')[0];
      if (from) {
        refs = books.find((b) => b.handbook === from) ?? books[0];
        continue;
      }
      if (isEntries && node.type === 'raw' && SEE_RE.test(node.value)) {
        closeEntry(); // another name in the list, which holds its own link
        out.push(node);
        continue;
      }
      if (isGlossary && node.type === 'raw' && LETTERS_RE.test(node.value)) {
        const heading = out.findLast((n) => n.tagName === 'h3');
        heading.properties.className = ['beside-letters'];
      }
      if (node.type === 'element' && /^h[1-6]$/.test(node.tagName)) {
        // The section about a word comes before those that only use it.
        node.properties = { ...node.properties, 'data-pagefind-weight': '8' };
        if (isEntries) closeEntry();
        const text = textOf(node).trim();
        sectionHeading = normalize(text.replace(NUMBER_RE, ''));
        if (isGlossary || /^h[12]$/.test(node.tagName)) used = new Set();
        if (isEntries && node.tagName === 'h3') {
          const [, base, inner] = text.match(/^(.*?)\s*\(([^)]*)\)$/) ?? [null, text, ''];
          self = { href: `${page}${sectionHash(text)}`, names: slug === 'acronyms' ? [inner] : [base] };
        }
        out.push(node);
        continue;
      }
      // Wide tables scroll sideways by themselves, not with the page.
      if (node.type === 'element' && node.tagName === 'table') {
        out.push({ type: 'element', tagName: 'div', properties: { className: ['table-scroll'], tabIndex: 0 }, children: [node] });
        continue;
      }
      out.push(node);
      if (isList) continue;
      if (TABLE_CAPTION_RE.test(textOf(node))) continue; // a table's caption
      if (node.type !== 'element' || !['p', 'ul', 'ol', 'blockquote'].includes(node.tagName)) continue;

      const here = (href) => (href.startsWith(`${page}#`) ? href.slice(href.indexOf('#')) : href);
      const take = (href, name) => {
        if (used.has(href) || href === self?.href || name === sectionHeading) return false;
        used.add(href);
        return true;
      };
      const skipWords = isCoded(textOf(node)); // sample weather reports and the like
      linkSubscripts(node, (base, sub) => {
        const to = refs.subscript(base, sub);
        return to && take(to.href, normalize(to.term ?? base + sub)) ? here(to.href) : null;
      });
      rewriteText(node, (value) => {
        const hits = crossReferences(value, slug, refs);
        const words = skipWords ? [] : [
          ...refs.matchTerms(value, slug).map((t) => ({ ...t, name: normalize(t.term) })),
          ...refs.acronymsIn(value, slug).filter((a) => a.to).map((a) => ({ ...a, href: a.to.href, name: normalize(a.to.term ?? a.to.sense.expansion) })),
        ].sort((a, b) => a.index - b.index || b.length - a.length);
        for (const w of words) {
          if (hits.some((f) => w.index < f.index + f.length && f.index < w.index + w.length)) continue;
          if (take(w.href, w.name)) hits.push({ ...w, href: here(w.href) });
        }
        return splitWithLinks(value, hits.sort((a, b) => a.index - b.index));
      });
    }
    if (isEntries) closeEntry();
    tree.children = out;
  };
}

function textOf(node) {
  if (node.type === 'text') return node.value;
  if (node.type === 'raw') return node.value.replace(/<[^>]+>/g, '');
  return (node.children ?? []).map(textOf).join('');
}
