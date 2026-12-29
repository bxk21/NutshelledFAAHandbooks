// The glossary and the acronym list all the handbooks share. Three handbooks
// print a glossary, and most of their terms are in two or three of them, so the
// site has one entry a term. See docs/glossary.md.
import { headingId, normalize, sectionHash } from './nutshell-match.mjs';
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
export const pointsTo = (definition) => plainText(definition).match(/^See (?!.*\.\s)(.+?)\.?$/)?.[1];
const withoutLetters = (heading) => plainText(heading).replace(/\s*\([^)]*\)$/, '');
/** Whether `heading` shows the words or letters `name`. */
const shows = (heading, name) => new RegExp(`(?<![A-Za-z0-9])${plainText(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`, 'i').test(plainText(heading));

/**
 * @param {{ handbook: string, entries: { heading: string, term: string, definition: string }[] }[]} books
 *   in the order their wording is preferred
 * @param {{ same?: string[][], letters?: Record<string, string>, notes?: Record<string, string> }} edits
 *   `same`: headings that name one term, the one to show first. `letters`: the words a symbol's letters
 *   stand for, by heading. `notes`: this site's own words, by heading. All write a subscript with an underscore: V_X.
 */
export function mergeGlossaries(books, { same = [], letters = {}, notes = {} } = {}) {
  const shownKey = new Map(same.flatMap(([shown, ...others]) => others.map((o) => [termKey(o), termKey(shown)])));
  const keyOf = (heading) => shownKey.get(termKey(heading)) ?? termKey(heading);
  const headings = books.flatMap((b) => b.entries.map((e) => e.heading));
  const byKey = new Map();
  for (const { handbook, entries } of books) {
    for (const { heading, definition } of entries) {
      const key = keyOf(heading);
      const entry = byKey.get(key) ?? { heading, definitions: [], also: [], letters: [] };
      if (termKey(heading) === key && termKey(entry.heading) !== key) entry.heading = heading;
      const alike = entry.definitions.find((d) => isSameWording(d.text, definition));
      if (!alike) entry.definitions.push({ text: definition, from: [handbook], headings: { [handbook]: heading } });
      else if (!alike.from.includes(handbook)) {
        alike.from.push(handbook);
        alike.headings[handbook] = heading;
      }
      byKey.set(key, entry);
    }
  }

  // ---- entries that only name another one: "ADC: See air data computer." and "OM: Outer marker."
  const byName = new Map();
  for (const name of [plainText, withoutLetters]) {
    for (const h of headings) if (!byName.has(normalize(name(h)))) byName.set(normalize(name(h)), keyOf(h));
  }
  const named = (d) => byName.get(normalize(pointsTo(d.text) ?? plainText(d.text)));
  const leadsTo = new Map();
  for (const [key, entry] of byKey) {
    const says = entry.definitions.filter((d) => !pointsTo(d.text) || (named(d) ?? key) !== key);
    if (says.length) entry.definitions = says;
    entry.definitions.sort((a, b) => Boolean(pointsTo(a.text)) - Boolean(pointsTo(b.text)));
    if (entry.definitions.every((d) => (named(d) ?? key) !== key)) leadsTo.set(key, named(entry.definitions[0]));
  }
  /** The key of the full entry that `key` leads to; itself when it is one, or when two only name each other. */
  const fullKey = (key) => {
    const passed = new Set();
    for (let at = key; !passed.has(at); at = leadsTo.get(at)) {
      if (!leadsTo.has(at)) return at;
      passed.add(at);
    }
    return key;
  };
  const entryOf = (heading) => byKey.get(fullKey(keyOf(heading)));

  // ---- the other names of an entry, each a line of its own in the list
  const see = [];
  const addName = (heading) => {
    const to = entryOf(heading);
    if (see.some((s) => termKey(s.heading) === termKey(heading))) return;
    see.push({ heading, to: to.heading });
    if (!shows(to.heading, withoutLetters(heading))) to.also.push(heading);
  };
  for (const [key, entry] of byKey) if (fullKey(key) !== key) addName(entry.heading);
  for (const other of same.flatMap(([, ...others]) => others)) {
    const heading = headings.find((h) => termKey(h) === termKey(other));
    // "Wings" would stand beside "Wing".
    if (heading && letterOf(plainText(heading)) !== letterOf(plainText(entryOf(heading).heading))) addName(heading);
  }

  const isKnown = (name) => headings.some((h) => termKey(h) === termKey(name) || marked(h).includes(`(${name})`));
  const holding = (name) => entryOf(headings.find((h) => termKey(h) === termKey(name)) ?? headings.find((h) => marked(h).includes(`(${name})`)) ?? name);
  for (const [name, text] of Object.entries(letters)) holding(name)?.letters.push({ name, text });
  for (const [name, note] of Object.entries(notes)) if (isKnown(name)) holding(name).note = note;

  for (const line of see) line.letters = entryOf(line.heading).letters.filter((l) => termKey(l.name) === termKey(line.heading));

  const alphabetical = (list) => list.sort((a, b) => order(plainText(a.heading), plainText(b.heading)));
  return {
    entries: alphabetical([...byKey].filter(([key]) => fullKey(key) === key).map(([, entry]) => entry)),
    /** Other names, and the heading of the entry each one leads to. */
    see: alphabetical(see),
    /** The shared heading of the entry a handbook calls `heading`, as plain text. */
    headingOf: (heading) => plainText(entryOf(heading)?.heading ?? heading),
    unknown: [...same.flat().filter((name) => !headings.some((h) => termKey(h) === termKey(name))), ...[...Object.keys(letters), ...Object.keys(notes)].filter((name) => !isKnown(name))],
    /** Entries that only say "See X." where no glossary has an X. */
    deadEnds: [...byKey.values()].filter((e) => e.definitions.every((d) => pointsTo(d.text) && !named(d))).map((e) => `${plainText(e.heading)}: ${plainText(e.definitions[0].text)}`),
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

const source = (names) => `<small class="from" data-pagefind-ignore>(${names.join(', ')})</small>`;
/** The handbooks a definition is from, each a link to the entry in its own glossary. */
const glossarySource = ({ from, headings }, names) => source(from.map((b) => `<a href="/${b}/glossary#${headingId(plainText(headings[b]))}">${names[b]}</a>`));
/** This site's own words, in a box of their own (docs/our-words.md). */
const ours = (...paragraphs) => ['<ins>', ...paragraphs, '</ins>'];
const withHeadings = (entries, write) => {
  const out = [];
  let letter = '';
  for (const e of entries) {
    const next = letterOf(plainText(e.heading));
    if (next !== letter) out.push(`## ${(letter = next)}`);
    out.push(...write(e));
  }
  return out;
};

const withSubs = (text) => text.replace(/_([A-Z0-9]+)/g, '<sub>$1</sub>');

/** rehype-faa-links.mjs marks the heading that these words stand beside. */
export const LETTERS_RE = /^<p data-letters>/;
/**
 * What a symbol's letters stand for. global.css puts it in the line of the heading before it, in parentheses.
 * It is not part of the heading, which gives the entry its address and its name in search. It has an attribute
 * and not a class, because Nutshell strips classes from its bubbles. A sentence, where a letter has no known
 * word, stays under the heading.
 */
function lettersHtml({ name, text }, heading) {
  const words = withSubs(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const symbol = shows(heading, name.replace('_', '')) ? '' : `${withSubs(name)}: `;
  return `<p${text.endsWith('.') ? '' : ' data-letters'}><ins>${symbol}${words}</ins></p>`;
}

/**
 * The heading "ADC" with "Air data computer" beside it, which opens the full entry in place. The heading is the
 * FAA's and the rest is this site's. The <hr> keeps the line out of the entry before it: Nutshell ends a section
 * there, or at a heading beside the entry's own, which this one, inside a <div>, is not.
 */
function seeLine({ heading, to, letters }) {
  const [, name, inside] = to.match(/^(.*?)\s*\(([^)]*)\)$/) ?? [];
  const shown = inside && plainText(inside) === plainText(heading) ? name : to;
  const id = headingId(plainText(heading));
  const after = letters.map((l) => lettersHtml(l, heading)).join('');
  return `<hr hidden>\n<div class="see${LETTERS_RE.test(after) ? ' with-letters' : ''}" data-pagefind-ignore><h3 id="${id}"><a href="#${id}">${plainHtml(heading)}</a></h3> (<a class="xref" href="${sectionHash(plainText(to))}"><span class="colon">:</span><ins>${plainHtml(shown)}</ins></a>) ${after}</div>`;
}
export const SEE_RE = /^<hr hidden>\s*<div class="see/;
/** A heading's Markdown as HTML, without emphasis or a correction's box. */
const plainHtml = (heading) => heading.replace(/\*+|<\/?ins>/g, '').replace(/\\(.)/g, '$1');

/**
 * The Markdown of the shared glossary, as mergeGlossaries() returns it. `names`: each handbook's short title.
 */
export function glossaryMarkdown({ entries, see }, names) {
  const all = [...entries, ...see].sort((a, b) => order(plainText(a.heading), plainText(b.heading)));
  return withHeadings(all, (e) => {
    if (e.to) return [seeLine(e)];
    const also = e.also.filter((name) => !e.letters.some((l) => termKey(l.name) === termKey(name)));
    const ownWords = [...(also.length ? [`Also called: ${also.map(plainHtml).join(', ')}.`] : []), ...(e.note ? [withSubs(e.note)] : [])];
    return [
      `### ${e.heading}`,
      ...e.letters.map((l) => lettersHtml(l, e.heading)),
      ...e.definitions.flatMap((d) => [fromMark(d.from), `${d.text} ${glossarySource(d, names)}`]),
      ...(ownWords.length ? ours(...ownWords) : []),
    ];
  }).join('\n\n');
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
    ...withHeadings(entries, (e) => [`### ${e.heading}`, fromMark(e.from), ...ours(`${escapeMd(e.text || sentence(e.expansion))} ${source(e.from.map((b) => names[b]))}`)]),
    ...(listed.length ? ['## In the FAA glossary', '<div data-pagefind-ignore>', listed.join('\n'), '</div>'] : []),
  ].join('\n\n');
}
