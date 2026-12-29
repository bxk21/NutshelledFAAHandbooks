// The glossary and the acronym list all the handbooks share. Three handbooks
// print a glossary, and most of their terms are in two or three of them, so the
// site has one entry a term. See docs/glossary.md.
import { normalize } from './nutshell-match.mjs';
import { marked, plainText } from './subscript.mjs';

const letterOf = (heading) => (/^[A-Za-z]/.test(heading) ? heading[0].toUpperCase() : '0–9');
const order = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true });

/** V<sub>MC</sub> and VMC are two terms that normalize() cannot tell apart. */
const termKey = (heading) => marked(heading).split('_').map(normalize).join('_');

const tokens = (text) => plainText(text).toLowerCase().match(/[a-z0-9]+/g) ?? [];

function commonLength(a, b) {
  let row = new Array(b.length + 1).fill(0);
  for (const word of a) {
    const next = [0];
    for (let j = 0; j < b.length; j++) next.push(word === b[j] ? row[j] + 1 : Math.max(row[j + 1], next[j]));
    row = next;
  }
  return row.at(-1);
}

/**
 * Whether two handbooks print one definition with a word or two changed. One
 * with another number in it is another definition, however alike the words.
 */
export function isSameWording(one, other) {
  const [a, b] = [tokens(one), tokens(other)];
  const numbers = (words) => words.filter((w) => /\d/.test(w)).sort().join(' ');
  return numbers(a) === numbers(b) && (2 * commonLength(a, b)) / (a.length + b.length) >= 0.9;
}

/** The term a "See lift coefficient." definition names. */
const pointsTo = (definition) => definition.match(/^See ([^.]+)\.$/)?.[1];
const isPointer = (definition) => Boolean(pointsTo(definition));

/**
 * @param {{ handbook: string, entries: { heading: string, term: string, definition: string }[] }[]} books
 *   in the order their wording is preferred
 * @param {{ same?: string[][], notes?: Record<string, string> }} edits
 *   `same`: headings that name one term, the one to show first. `notes`: this site's own words, by heading.
 *   Both write a subscript with an underscore: V_X.
 */
export function mergeGlossaries(books, { same = [], notes = {} } = {}) {
  const shownKey = new Map(same.flatMap(([shown, ...others]) => others.map((o) => [termKey(o), termKey(shown)])));
  const keyOf = (heading) => shownKey.get(termKey(heading)) ?? termKey(heading);
  const byKey = new Map();
  for (const { handbook, entries } of books) {
    for (const { heading, definition } of entries) {
      const key = keyOf(heading);
      const entry = byKey.get(key) ?? { heading, definitions: [] };
      if (termKey(heading) === key && termKey(entry.heading) !== key) entry.heading = heading;
      const alike = entry.definitions.find((d) => isSameWording(d.text, definition));
      if (!alike) entry.definitions.push({ text: definition, from: [handbook] });
      else if (!alike.from.includes(handbook)) alike.from.push(handbook);
      byKey.set(key, entry);
    }
  }
  const sameTerm = new Map([...shownKey].map(([key, shown]) => [key.replace(/_/g, ''), shown]));
  for (const [key, entry] of byKey) {
    const toItself = (d) => pointsTo(d.text) && sameTerm.get(normalize(pointsTo(d.text))) === key;
    if (!entry.definitions.every(toItself)) entry.definitions = entry.definitions.filter((d) => !toItself(d));
    entry.definitions.sort((a, b) => isPointer(a.text) - isPointer(b.text));
  }

  const unknown = [...same.flat(), ...Object.keys(notes)].filter((name) => !books.some((b) => b.entries.some((e) => termKey(e.heading) === termKey(name))));
  for (const [name, note] of Object.entries(notes)) {
    const entry = byKey.get(keyOf(name));
    if (entry) entry.note = note;
  }
  return {
    entries: [...byKey.values()].sort((a, b) => order(plainText(a.heading), plainText(b.heading))),
    /** The shared heading of the entry a handbook calls `heading`, as plain text. */
    headingOf: (heading) => plainText(byKey.get(keyOf(heading))?.heading ?? heading),
    unknown,
  };
}

/** The handbooks' acronym pages (references.mjs, acronymPage) as one: a meaning in two of them is one entry. */
export function mergeAcronyms(books) {
  const own = new Map();
  const inGlossary = new Map();
  const conflicts = [];
  for (const { handbook, page } of books) {
    for (const a of page.own) {
      const key = normalize(a.heading);
      const entry = own.get(key);
      if (!entry) own.set(key, { ...a, from: [handbook] });
      else {
        entry.from.push(handbook);
        if (a.text !== entry.text) conflicts.push({ heading: a.heading, texts: [entry.text, a.text] });
      }
    }
    for (const g of page.glossary) inGlossary.set(`${g.abbr} ${g.href}`, g);
  }
  return {
    own: [...own.values()].sort((a, b) => order(a.heading, b.heading)),
    glossary: [...inGlossary.values()].sort((a, b) => order(a.abbr, b.abbr) || order(a.term, b.term)),
    conflicts,
  };
}

/** Says whose words follow. rehype-faa-links.mjs reads it to link them as that handbook does, and removes it. */
const fromMark = (from) => `<!--from ${from.join(' ')}-->`;
export const FROM_RE = /^<!--from ([a-z ]+)-->$/;

const source = (from, names) => `<small class="from" data-pagefind-ignore>(${from.map((b) => names[b]).join(', ')})</small>`;
/** This site's own words, in a box of their own (docs/our-words.md). */
const ours = (...paragraphs) => ['<ins>', ...paragraphs, '</ins>'];
const withHeadings = (entries, write) => {
  const out = [];
  let letter = '';
  for (const e of entries) {
    const next = letterOf(plainText(e.heading));
    if (next !== letter) out.push(`## ${(letter = next)}`);
    out.push(`### ${e.heading}`, ...write(e));
  }
  return out;
};

/** The Markdown of the shared glossary's entries. `names`: each handbook's short title. */
export function glossaryMarkdown(entries, names) {
  return withHeadings(entries, (e) => [
    ...e.definitions.flatMap((d) => [fromMark(d.from), `${d.text} <ins>${source(d.from, names)}</ins>`]),
    ...(e.note ? ours(`**Site note:** ${e.note.replace(/_([A-Z0-9]+)/g, '<sub>$1</sub>')}`) : []),
  ]).join('\n\n');
}

const escapeMd = (t) => t.replace(/([\\`*_[\]<>])/g, '\\$1');
const sentence = (t) => `${t[0].toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? '' : '.'}`;
function abbrMd(abbr) {
  const [base, sub] = abbr.split('_');
  return `${escapeMd(base)}${sub ? `<sub>${sub}</sub>` : ''}`;
}

/** The Markdown of the shared acronym page's entries, then links to the ones the glossary defines. */
export function acronymsMarkdown({ own, glossary }, names) {
  const entries = own.map((a) => ({ ...a, heading: `${abbrMd(a.abbr)} (${escapeMd(a.expansion)})` }));
  const listed = glossary.map(({ abbr, href, term }) => {
    // "Air data computer", without repeating the letters after the term.
    const name = term.replace(/\s*\(([^)]*)\)$/, (all, inner) => (inner === abbr.replace('_', '') ? '' : all));
    return `- [:${abbrMd(abbr)}](${href})${name === abbr.replace('_', '') ? '' : `: ${escapeMd(name)}`}`;
  });
  return [
    ...withHeadings(entries, (e) => [fromMark(e.from), ...ours(`${escapeMd(e.text || sentence(e.expansion))} ${source(e.from, names)}`)]),
    ...(listed.length ? ['## In the FAA glossary', listed.join('\n')] : []),
  ].join('\n\n');
}
