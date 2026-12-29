// Everything in a handbook that a link can point at: chapters, sections,
// figures, glossary terms and acronyms. The page links (rehype-faa-links.mjs),
// and the acronym page and check (scripts/build-lists.mjs) read it, so they
// agree on what each word means.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { ACRONYM_RE, definitionsIn, expansionKey, glossaryAcronyms, hyphenated, isCoded, paragraphs } from './acronyms.mjs';
import { figureHash, normalize, sectionHash, tableHash } from './nutshell-match.mjs';
import { LABEL, NUMBER_RE, isWordList, partName, withoutShorthand } from './parts.mjs';
import { mergeGlossaries, pointsTo } from './shared-lists.mjs';
import { marked, plainText } from './subscript.mjs';

const CONTENT = new URL('../content/handbooks/', import.meta.url);
const SOURCES = new URL('../../sources/', import.meta.url);

const STATES = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));

const decode = (t) => t.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

export function glossaryEntries(markdown) {
  return markdown.split(/^### /m).slice(1).map((block) => {
    const [headingLine, ...rest] = block.split('\n');
    return { heading: headingLine, term: plainText(headingLine), definition: rest.join('\n').split(/\n#{1,3} /)[0].trim() };
  });
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The words around a match, with the match itself in ‹›: what the rules in sources/ are tested on. */
const around = (text, index, length) => `${text.slice(Math.max(0, index - 80), index)}‹${text.slice(index, index + length)}›${text.slice(index + length, index + length + 80)}`;

/** Whether a glossary term's rule lets it link here: { chapters, when, unless }, each optional. */
function allows(rule, context, chapter) {
  if (rule.chapters && !rule.chapters.includes(chapter)) return false;
  if (rule.when && !new RegExp(rule.when, 'i').test(context)) return false;
  return !(rule.unless && new RegExp(rule.unless, 'i').test(context));
}

/**
 * Finds glossary terms in running text: whole words, longest first. A term with
 * a rule links only where the rule allows it.
 */
function termMatcher(entries, skip, rules, hrefOf, chapterOf) {
  const byNormal = new Map(entries.map((e) => [normalize(e.term), e]));
  const forms = new Map();
  for (const e of entries) {
    const target = followSee(e, byNormal);
    if (skip.has(e.term) || skip.has(target.term)) continue;
    const base = e.term.replace(/\s*\([^)]*\)\s*$/, '');
    for (const text of [e.term, base]) {
      if (text.length >= 4 && /[a-z]/.test(text) && !forms.has(text.toLowerCase())) forms.set(text.toLowerCase(), target.term);
    }
  }
  if (!forms.size) return () => [];
  const pattern = [...forms.keys()].sort((a, b) => b.length - a.length).map(escapeRe).join('|');
  const re = new RegExp(`(?<![\\w-])(${pattern})(?![\\w-])`, 'gi');
  return (text, slug) => [...text.matchAll(re)].flatMap((m) => {
    const hit = { index: m.index, length: m[1].length, text: m[1], term: forms.get(m[1].toLowerCase()) };
    const rule = rules[hit.term];
    return !rule || allows(rule, around(text, m.index, m[1].length), chapterOf(slug)) ? [{ ...hit, href: hrefOf(hit.term) }] : [];
  });
}

/** Where an appendix opens in place: what it says before its first heading, or its first section. */
function opening(part) {
  const body = part.markdown.replace(/^---\n[\s\S]*?\n---\n/, '').trim();
  const first = body.match(/^#{2,6} (.+)/)?.[1];
  return sectionHash(first ? plainText(first) : partName(part));
}

/** "See air data computer." entries stand for the entry they name. */
function followSee(entry, byNormal) {
  const name = pointsTo(entry.definition);
  return (name && byNormal.get(normalize(name))) || entry;
}

/**
 * @param {{ handbook: string, parts: { slug: string, chapter?: number, title: string, markdown: string }[],
 *   glossary?: string, skipTerms?: string[], termRules?: any, acronyms?: any, base?: any, sharedHeading?: (heading: string) => string }} input
 * `base`: the references of another handbook, asked about acronyms this one does not explain.
 * `sharedHeading`: what the shared glossary calls an entry of this handbook's.
 */
export function buildReferences({ handbook, parts, glossary = '', skipTerms = [], termRules = {}, acronyms = {}, base = null, sharedHeading = plainText }) {
  const entries = glossaryEntries(glossary);
  const byNormal = new Map(entries.map((e) => [normalize(e.term), e]));
  const headings = new Map(entries.map((e) => [e.term, sharedHeading(e.heading)]));
  const glossaryHref = (term) => `/glossary${sectionHash(headings.get(term))}`;
  // A misspelled name, or a term a new edition of the glossary dropped: npm run check:acronyms says so.
  const words = entries.length || !base ? entries : base.entries;
  const unknownTerms = [...skipTerms, ...Object.keys(termRules)].filter((name) => !words.some((e) => e.term === name));
  // A handbook without a glossary uses the words of the one it extends, as far as its own rules allow.
  const borrowTerms = (text, slug) => base.matchTerms(text, slug).filter((t) => !skipTerms.includes(t.term)
    && (!termRules[t.term] || allows(termRules[t.term], around(text, t.index, t.length))));
  const matchTerms = !entries.length && base ? borrowTerms : termMatcher(entries, new Set(skipTerms), termRules, glossaryHref, (slug) => parts.find((p) => p.slug === slug)?.chapter);

  // ---- chapters, sections and figures
  const chapters = new Map();
  const appendices = new Map(); // "C" → its address
  const figures = new Map();
  const tables = new Map();
  const numbered = new Map(); // "24.3.1" → its section
  const sections = [];
  const prose = new Map();
  for (const p of parts) {
    if (p.appendix) appendices.set(p.appendix, { slug: p.slug, title: p.title, href: `/${handbook}/${p.slug}${opening(p)}` });
    if (p.chapter && !chapters.has(p.chapter)) chapters.set(p.chapter, p); // the first section of a divided chapter
    if (isWordList(p)) continue;
    prose.set(p.slug, paragraphs(withoutShorthand(p)));
    for (const h of p.markdown.matchAll(/^(#{2,6}) (.+)$/gm)) {
      const text = plainText(h[2]);
      sections.push({ slug: p.slug, chapter: p.chapter, appendix: p.appendix, depth: h[1].length, text, marked: marked(h[2]), key: expansionKey(text.replace(NUMBER_RE, '').replace(/\s*\([^)]*\)/g, '')), href: `/${handbook}/${p.slug}${sectionHash(text)}` });
    }
    const blocks = p.markdown.split(/\n\n+/);
    for (const [i, b] of blocks.entries()) {
      const number = b.match(new RegExp(`^\\*\\*Table (${LABEL})\\.\\*\\*`))?.[1];
      const length = number ? blocks.slice(i, i + 4).findIndex((o) => o.startsWith('|')) + 1 : 0;
      if (length) tables.set(number, { slug: p.slug, hash: tableHash(plainText(b), length) });
    }
    for (const f of p.markdown.matchAll(new RegExp(`<figure id="figure-(${LABEL}[A-Z]?)"[\\s\\S]*?<em>([\\s\\S]*?)</em>`, 'g'))) {
      const figure = { slug: p.slug, hash: figureHash(f[1], decode(plainText(f[2]))) };
      figures.set(f[1], figure);
      const whole = f[1].replace(/[A-Z]$/, ''); // "Figure 13-5" for 13-5A and 13-5B
      if (!figures.has(whole)) figures.set(whole, figure);
    }
  }
  for (const s of sections) {
    const number = s.text.match(NUMBER_RE)?.[1];
    if (number) numbered.set(number, s);
  }
  const sectionAt = new Map(sections.map((s) => [`${s.slug}\n${normalize(s.text)}`, s]));

  // ---- acronyms
  const own = new Map(); // written for this site: abbr → senses
  for (const [abbr, expansion, text, inherited] of acronyms.entries ?? []) {
    own.set(abbr, [...(own.get(abbr) ?? []), { abbr, expansion, text, inherited }]);
  }
  const inGlossary = glossaryAcronyms(entries, acronyms.glossary?.notAbbreviations);
  const ignoredWords = new Set(Object.values(acronyms.ignore?.words ?? {}).flat());
  const ignoredRe = acronyms.ignore?.patterns?.length ? new RegExp(`^(?:${acronyms.ignore.patterns.join('|')})$`) : /$^/;
  const byKey = new Map();
  for (const e of entries) {
    const key = expansionKey(e.term.replace(/\s*\([^)]*\)\s*$/, ''));
    if (key && !byKey.has(key)) byKey.set(key, followSee(e, byNormal));
  }

  // Abbreviations with a subscript, written V_NE here: V<sub>MC</sub> is not VMC.
  const subscripted = new Map();
  for (const m of glossary.replace(/<\/?ins>/g, '').matchAll(/^### (.*?([A-Z])\*{0,3}<sub>([A-Z0-9]+)<\/sub>.*)$/gm)) {
    const entry = byNormal.get(normalize(plainText(m[1])));
    if (entry && !subscripted.has(`${m[2]}_${m[3]}`)) subscripted.set(`${m[2]}_${m[3]}`, followSee(entry, byNormal));
  }

  const detected = new Map(); // abbr → [{ slug, expansion, section }]
  for (const [slug, ps] of prose) {
    for (const p of ps) {
      for (const d of definitionsIn(p.text)) detected.set(d.abbr, [...(detected.get(d.abbr) ?? []), { slug, ...d, section: p.section }]);
    }
  }
  /** What the base handbook says, unless this one spells the letters out as something else. */
  function fromBase(abbr) {
    const to = base?.acronym(abbr, null);
    if (!to) return null;
    const meaning = expansionKey(to.sense?.expansion ?? to.term.replace(/\s*\([^)]*\)\s*$/, ''));
    const here = detected.get(abbr);
    if (here && to.term !== abbr && !acronyms.sameInBase?.includes(abbr) && !here.some((d) => expansionKey(d.expansion) === meaning)) return null;
    return to;
  }

  // Senses the text spells out but nobody has explained: listed with their spelling alone.
  const auto = new Map();
  for (const [abbr, found] of detected) {
    if (own.has(abbr) || inGlossary.has(abbr) || byNormal.get(normalize(abbr))?.term === abbr || ignoredWords.has(abbr) || ignoredRe.test(abbr)) continue;
    if (found.some((d) => byKey.has(expansionKey(d.expansion))) || fromBase(abbr)) continue;
    auto.set(abbr, [{ abbr, expansion: found[0].expansion, text: '' }]);
  }

  const heading = (s) => `${s.abbr.replace('_', '')} (${s.expansion})`;
  const fromGlossary = (entry) => ({ href: glossaryHref(entry.term), term: entry.term });
  const fromOwn = (sense) => {
    const entry = byKey.get(expansionKey(sense.expansion));
    return entry ? fromGlossary(entry) : { href: `/acronyms${sectionHash(heading(sense))}`, sense };
  };

  /** What `abbr` means in the part `slug`, among the words `context`: { href, term | sense }, or null. */
  function acronym(abbr, slug, context = '') {
    if (acronyms.misprints?.[abbr]) return subscript(...acronyms.misprints[abbr].split('_')); // "VSO" for V<sub>S0</sub>
    const senses = own.get(abbr) ?? [];
    const g = inGlossary.get(abbr);
    // An "airport code" the base handbook explains is an acronym after all: PAPI.
    if (!senses.length && !g && (ignoredWords.has(abbr) || ignoredRe.test(abbr))) return fromBase(abbr);
    const meaning = (expansion) => {
      const key = expansionKey(expansion);
      const sense = senses.find((s) => expansionKey(s.expansion) === key);
      return sense ? fromOwn(sense) : byKey.has(key) ? fromGlossary(byKey.get(key)) : null;
    };
    for (const [expansion, when] of Object.entries(acronyms.contexts?.[abbr] ?? {})) {
      const to = new RegExp(when).test(context) && meaning(expansion);
      if (to) return to;
    }
    for (const d of detected.get(abbr) ?? []) {
      const to = d.slug === slug && meaning(d.expansion);
      if (to) return to;
    }
    if (g && slug === 'glossary') return fromGlossary(g); // the glossary uses its own words
    // This handbook's glossary knows better than an entry written for another handbook.
    if (senses.length && !(g && senses[0].inherited)) return fromOwn(senses[0]);
    if (g) return fromGlossary(g);
    const exact = byNormal.get(normalize(abbr));
    if (exact && exact.term === abbr && !exact.heading.includes('<sub>')) return fromGlossary(followSee(exact, byNormal));
    if (auto.has(abbr)) return fromOwn(auto.get(abbr)[0]);
    const other = fromBase(abbr);
    if (other) return other;
    const spelled = detected.get(abbr)?.map((d) => byKey.get(expansionKey(d.expansion))).find(Boolean);
    if (spelled) return fromGlossary(spelled);
    if (/[A-Z]{3}S$/.test(abbr)) return acronym(abbr.slice(0, -1), slug);
    return null;
  }

  /** What "V" with the subscript "NE" means, as acronym() returns it. */
  function subscript(letter, printed) {
    const sub = acronyms.misprints?.[`${letter}_${printed}`] ?? printed;
    const key = `${letter}_${sub}`;
    if (subscripted.has(key)) return fromGlossary(subscripted.get(key));
    return own.has(key) ? fromOwn(own.get(key)[0]) : base?.subscript(letter, sub) ?? null;
  }

  /** Acronyms in a stretch of text, with what each one means there (`to` is null when unknown). */
  function acronymsIn(printed, slug) {
    const hits = [];
    const text = hyphenated(printed);
    for (const m of text.matchAll(ACRONYM_RE)) {
      if (STATES.has(m[1]) && /[a-z], $/.test(text.slice(0, m.index))) continue; // "Washington, DC"
      const to = acronym(m[1], slug, around(printed, m.index, m[0].length));
      if (!to && (ignoredWords.has(m[1]) || ignoredRe.test(m[1]))) continue;
      if (to || !m[1].includes('/')) {
        hits.push({ index: m.index, length: m[0].length, text: printed.slice(m.index, m.index + m[0].length), abbr: m[1], to });
        continue;
      }
      let at = m.index; // "VASI/PAPI" is two acronyms
      for (const piece of m[1].split('/')) {
        if (piece.length > 1) hits.push({ index: at, length: piece.length, text: piece, abbr: piece, to: acronym(piece, slug) });
        at += piece.length + 1;
      }
    }
    return hits;
  }

  // ---- "read more": the sections that say most about a term
  const mentions = new Map(); // href → Map(section → count)
  for (const [slug, ps] of prose) {
    for (const p of ps) {
      const section = sectionAt.get(`${slug}\n${normalize(p.section)}`);
      if (!section || p.heading || isCoded(p.text)) continue;
      const hrefs = [...matchTerms(p.text, slug).map((t) => t.href), ...acronymsIn(p.text, slug).filter((a) => a.to).map((a) => a.to.href)];
      for (const href of hrefs) {
        const per = mentions.get(href) ?? new Map();
        per.set(section, (per.get(section) ?? 0) + 1);
        mentions.set(href, per);
      }
    }
  }
  const GENERAL = new Set(['introduction', 'chapter summary']);

  /** Up to `max` chapter sections about the entry at `href` named `names`; `named` when the heading names it too. */
  function related(href, names, max = 3) {
    const keys = [...new Set(names.map(expansionKey))].filter((k) => k.length > 2);
    const per = mentions.get(href) ?? new Map();
    const scored = [];
    // A word used all over (NM, FAA) is not what any section using it is about.
    const enough = per.size > 15 ? Infinity : 2;
    for (const s of sections) {
      if (GENERAL.has(s.key)) continue;
      const count = per.get(s) ?? 0;
      const named = keys.some((k) => s.key === k) ? 3 : keys.some((k) => ` ${s.key} `.includes(` ${k} `)) ? 1 : 0;
      // A heading that only contains the word must also use it: "Dead Reckoning" is not about "dead".
      if (named === 3 || (named && count) || count >= enough) scored.push({ s, named: named > 0, score: named * 100 + Math.min(count, 50) - s.depth });
    }
    // With one or two places to look, each is worth reading; with more, the first few would be arbitrary.
    if (!scored.length && per.size <= 2) for (const [s] of per) if (!GENERAL.has(s.key)) scored.push({ s, score: 0 });
    return scored.sort((a, b) => b.score - a.score).slice(0, max).map(({ s, named = false }) => ({ ...s, named }));
  }

  /** Entries for the acronym page, A to Z: this site's own senses, then those the glossary defines. */
  function acronymPage() {
    const mine = [];
    // "Maneuvering speed (V<sub>A</sub>)" is listed as V_A.
    const shown = (g) => marked(entries.find((e) => e.term === g.term).heading).match(/\((\w+_\w+)\)$/)?.[1] ?? g.abbr;
    const theirs = new Map([...inGlossary.values()].map((g) => [shown(g), fromGlossary(g)]));
    for (const senses of [...own.values(), ...auto.values()]) {
      for (const s of senses) {
        const to = fromOwn(s);
        if (to.sense) mine.push({ ...s, heading: heading(s), href: to.href });
        else theirs.set(s.abbr, to);
      }
    }
    const order = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' });
    const listed = (found) => [...found].sort(([a], [b]) => order(a, b)).map(([abbr, to]) => ({ abbr, ...to, term: to.term ?? to.sense.expansion }));
    return {
      own: mine.sort((a, b) => order(a.heading, b.heading)),
      glossary: listed(theirs),
    };
  }

  /** Acronyms used in the chapters that nothing explains: [{ abbr, count, slug, context }]. */
  function unexplained() {
    const lower = new Set([...prose.values()].flat().flatMap((p) => p.text.match(/\b[a-z]{3,}\b/g) ?? []));
    const out = new Map();
    for (const [slug, ps] of prose) {
      for (const p of ps) {
        if (p.heading || isCoded(p.text)) continue;
        for (const a of acronymsIn(p.text, slug)) {
          if (a.to || ignoredWords.has(a.abbr) || ignoredRe.test(a.abbr)) continue;
          if (lower.has(a.abbr.toLowerCase())) continue; // an ordinary word in capitals
          const e = out.get(a.abbr) ?? { abbr: a.abbr, count: 0, slug, context: p.text.slice(Math.max(0, a.index - 50), a.index + 50) };
          e.count++;
          out.set(a.abbr, e);
        }
      }
    }
    for (const p of parts.filter((p) => !isWordList(p))) {
      for (const m of p.markdown.matchAll(/([A-Z]{1,2}(?:\/[A-Z])?)<sub>([A-Z0-9]+)<\/sub>/g)) {
        if (!subscript(m[1], m[2])) out.set(m[0], { abbr: m[0], count: 1, slug: p.slug, context: p.markdown.slice(Math.max(0, m.index - 50), m.index + 50) });
      }
    }
    return [...out.values()].sort((a, b) => b.count - a.count);
  }

  /**
   * Acronyms that open something else than what the text spells out beside them: "infrared (IR)" opening the
   * military training route of another handbook. A spelling that shares a word with what opens is the same
   * meaning, worded a little differently. `notDefinitions` lists the bracketed letters that spell nothing out.
   */
  function otherMeanings() {
    const stems = (t) => expansionKey(t).split(' ').map((w) => w.slice(0, 4));
    const out = new Map();
    for (const [slug, ps] of prose) {
      for (const p of ps) {
        for (const d of definitionsIn(p.text)) {
          const to = acronymsIn(p.text, slug).find((a) => a.abbr === d.abbr)?.to;
          const opens = to?.sense?.expansion ?? to?.term.replace(/\s*\([^)]*\)\s*$/, '');
          if (!opens || to.term === d.abbr || expansionKey(acronyms.notDefinitions?.[d.abbr] ?? '') === expansionKey(d.expansion)) continue;
          if (!stems(opens).some((w) => stems(d.expansion).includes(w))) out.set(`${d.abbr} ${expansionKey(d.expansion)}`, { abbr: d.abbr, slug, expansion: d.expansion, opens });
        }
      }
    }
    return [...out.values()];
  }

  return { handbook, entries, unknownTerms, otherMeanings, chapters, appendices, lists: new Set(parts.filter(isWordList).map((p) => p.slug)), figures, tables, numbered, sections, matchTerms, glossaryHref, acronym, acronymsIn, subscript, related, acronymPage, unexplained, autoAcronyms: () => [...auto.values()].flat() };
}

/** One handbook's acronym list, plus the entries of the one it extends that its own chapters use. */
function acronymList(handbook, text) {
  const list = readJson(new URL(`acronyms/${handbook}.json`, SOURCES));
  if (!list?.extends) return { list };
  const base = readJson(new URL(`acronyms/${list.extends}.json`, SOURCES));
  const mine = new Set(list.entries.map(([abbr]) => abbr));
  const used = (abbr) => {
    const [name, sub] = abbr.split('_');
    return new RegExp(`(?<![A-Za-z])${escapeRe(name)}${sub ? `\\*{0,3}<sub>${sub}</sub>` : '(?![A-Z])'}`).test(text);
  };
  return { base: loadReferences(list.extends), list: {
    ...list,
    entries: [...list.entries, ...base.entries.filter(([abbr]) => !mine.has(abbr) && used(abbr)).map((e) => [...e.slice(0, 3), true])],
    contexts: { ...base.contexts, ...list.contexts },
    ignore: { patterns: [...base.ignore.patterns, ...(list.ignore?.patterns ?? [])], words: { base: Object.values(base.ignore.words).flat(), ...list.ignore?.words } },
  } };
}

/** The handbooks that print a glossary, with its entries, in the order their wording is preferred. */
export function glossaryBooks() {
  return Object.keys(readJson(new URL('handbooks.json', SOURCES)))
    .map((handbook) => ({ handbook, file: new URL(`${handbook}/glossary.md`, CONTENT) }))
    .filter(({ file }) => existsSync(file))
    .map(({ handbook, file }) => ({ handbook, entries: glossaryEntries(readFileSync(file, 'utf8')) }));
}

let shared;
/** The one glossary made of the handbooks' own. */
export const sharedGlossary = () => (shared ??= mergeGlossaries(glossaryBooks(), readJson(new URL('glossary.json', SOURCES))));

const readJson = (url) => (existsSync(url) ? JSON.parse(readFileSync(url, 'utf8')) : undefined);
const cache = new Map();

/** References for a handbook, from its converted Markdown on disk. */
export function loadReferences(handbook) {
  if (cache.has(handbook)) return cache.get(handbook);
  const dir = new URL(`${handbook}/`, CONTENT);
  const listed = readJson(new URL('handbooks.json', SOURCES))[handbook];
  const files = new Set(readdirSync(dir));
  const read = (slug) => readFileSync(new URL(`${slug}.md`, dir), 'utf8');
  const parts = listed.parts.filter((p) => ['chapter', 'appendix'].includes(p.kind) && files.has(`${p.slug}.md`)).map((p) => ({ ...p, markdown: read(p.slug) }));
  const acronyms = acronymList(handbook, parts.filter((p) => !isWordList(p)).map(withoutShorthand).join('\n'));
  const glossaryLinks = readJson(new URL(`glossary-links/${handbook}.json`, SOURCES));
  const refs = buildReferences({
    handbook,
    parts,
    glossary: files.has('glossary.md') ? read('glossary') : '',
    skipTerms: Object.keys(glossaryLinks?.skip ?? {}),
    termRules: glossaryLinks?.rules,
    acronyms: acronyms.list,
    base: acronyms.base,
    sharedHeading: sharedGlossary().headingOf,
  });
  cache.set(handbook, refs);
  return refs;
}
