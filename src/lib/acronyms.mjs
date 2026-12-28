// Finds acronyms in the handbook text and works out what each one means.
//
// The FAA spells most acronyms out where it first uses them ("angle of attack
// (AOA)"), so meanings are read from the text itself, chapter by chapter: GS is
// the glideslope in one chapter and groundspeed in another. Where the text never
// says, the glossary's own "Term (ABC)" headings are used, and after that the
// entries written for this site in sources/acronyms/.
import { plainText } from './subscript.mjs';

/** An acronym as printed: 2+ characters, mostly capitals, optional plural s. */
export const ACRONYM_RE = /(?<![\w/.-])([A-Z][A-Z0-9]*(?:[/&-][A-Z0-9]+)*[A-Z0-9])(s|’s)?(?![\w/-])/g;

/** "ADS−B" and "ADS–B", set with a minus sign or a dash, as "ADS-B". Same length, so positions hold. */
export const hyphenated = (text) => text.replace(/(?<=[A-Z])[−–](?=[A-Z]\b)/g, '-');

const words = (text) => text.match(/[A-Za-z0-9][A-Za-z0-9’']*/g) ?? [];

/**
 * The words just before "(ABC)" that ABC stands for, or null. Each letter must
 * begin a word or continue inside one, and the first letter must begin the
 * first word (the Schwartz-Hearst rule).
 */
export function expansionBefore(before, abbr) {
  const letters = abbr.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
  const max = Math.min(letters.length + 5, letters.length * 2);
  const clause = before.split(/[.;:()[\]]\s/).at(-1).trimEnd();
  const tokens = [...clause.matchAll(/[A-Za-z0-9][A-Za-z0-9’']*/g)];
  const start = tokens[Math.max(0, tokens.length - max)]?.index;
  if (start === undefined) return null;
  const text = clause.slice(start);
  let i = text.length - 1;
  for (let l = letters.length - 1; l >= 0; l--) {
    while (i >= 0 && (text[i].toLowerCase() !== letters[l] || (l === 0 && i > 0 && /[A-Za-z0-9]/.test(text[i - 1])))) i--;
    if (i < 0) return null;
    i--;
  }
  const found = text.slice(i + 1).trim();
  const count = words(found).length;
  // A one-word "expansion" of a long acronym is a coincidence of letters.
  if (count < 2 && letters.length > 2 && !/^[a-z]+$/i.test(found)) return null;
  if (count < 2 && found.length < letters.length * 2) return null;
  if (found.toUpperCase() === found) return null;
  // Most letters should start words; otherwise the match wandered.
  const initials = words(found).map((w) => w[0].toLowerCase()).join('');
  let hit = 0;
  for (const ch of letters) if (initials.includes(ch, hit)) hit = initials.indexOf(ch, hit) + 1;
  const starts = [...letters].filter((ch) => initials.includes(ch)).length;
  if (count > 1 && starts < Math.ceil(letters.length / 2)) return null;
  return found;
}

/** Every "expansion (ABC)" and "ABC (expansion)" in one paragraph. */
export function definitionsIn(printed) {
  const text = hyphenated(printed);
  const out = [];
  for (const m of text.matchAll(/\(([A-Z][A-Za-z0-9/&-]*[A-Z0-9])(?:s)?\)/g)) {
    const expansion = expansionBefore(text.slice(0, m.index), m[1]);
    if (expansion) out.push({ abbr: m[1], expansion });
  }
  for (const m of text.matchAll(/(?<![\w/-])([A-Z][A-Z0-9/&-]*[A-Z0-9])s? \(([a-zA-Z][^()]{5,70})\)/g)) {
    const expansion = expansionBefore(m[2], m[1]);
    if (expansion && expansion.length >= m[2].length - 2) out.push({ abbr: m[1], expansion });
  }
  return out;
}

/** A coded line ("METAR KGGG 161753Z AUTO 14021G26KT …") or a shouted one: not prose, so nothing in it is linked. */
export function isCoded(text) {
  const all = text.match(/[A-Za-z0-9/+]+/g) ?? [];
  const caps = all.filter((w) => /[A-Z]/.test(w) && !/[a-z]/.test(w)).length;
  return all.length >= 4 && caps / all.length > 0.5;
}

const singular = (w) => w.replace(/(?<=[a-z]{3})s$/, '');
/** Key under which two spellings of one expansion are the same meaning. */
export const expansionKey = (text) => words(text.toLowerCase().replace(/[-–]/g, ' ')).filter((w) => !['of', 'the', 'and', 'for', 'to', 'in'].includes(w)).map(singular).join(' ');

const plain = (md) => md.replace(/<br>/g, ' ').replace(/<sub>.*?<\/sub>/g, '').replace(/<[^>]+>/g, '').replace(/[*]+/g, '').replace(/\\(.)/g, '$1');

/**
 * Prose paragraphs of a converted part, each with the headings it sits under.
 * @returns {{ text: string, section: string, depth: number }[]}
 */
export function paragraphs(markdown) {
  const out = [];
  let section = '';
  const body = markdown.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/<(figure|pre)[\s\S]*?<\/\1>/g, '').replace(/`[^`\n]*`/g, '');
  for (const block of body.split(/\n\n+/)) {
    const h = block.match(/^#{1,6} (.*)$/);
    if (h) section = plainText(h[1]);
    for (const line of block.split('\n')) {
      const text = plain(line.replace(/^(#{1,6}|-|\d+\.|[a-z]\.) /, '')).trim();
      if (text) out.push({ text, section, heading: Boolean(h) });
    }
  }
  return out;
}

/** Acronyms in the glossary's headings: "Center of gravity (CG)" → CG. */
export function glossaryAcronyms(entries, skip = []) {
  const out = new Map();
  for (const { term } of entries) {
    const m = hyphenated(term).match(/^(.*?)\s*\(([A-Z][A-Za-z0-9/-]*[A-Z0-9])\)$/);
    if (m && !skip.includes(term)) out.set(m[2], { abbr: m[2], expansion: m[1], term });
  }
  return out;
}
