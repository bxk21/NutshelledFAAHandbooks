// Writes the glossary and the acronym page all the handbooks share, into
// src/content/shared/, before every build. They are generated, not committed:
// the glossary is made of the handbooks' own (src/lib/shared-lists.mjs), and
// the acronyms' meanings come from the chapters, the glossaries and
// sources/acronyms/, so what a new edition changes shows without anyone editing a list.
//   node scripts/build-lists.mjs           write the pages
//   node scripts/build-lists.mjs --check   also exit 1 when a chapter uses an acronym nothing explains,
//                                          opens another meaning than the one it spells out, two handbooks'
//                                          lists explain one meaning differently, a glossary entry leads nowhere, or sources/glossary.json or
//                                          sources/glossary-links/ names a term the glossary lacks
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadReferences, sharedGlossary } from '../src/lib/references.mjs';
import { acronymsMarkdown, glossaryMarkdown, mergeAcronyms } from '../src/lib/shared-lists.mjs';

const root = new URL('..', import.meta.url);
const handbooks = JSON.parse(readFileSync(new URL('sources/handbooks.json', root), 'utf8'));
const names = Object.fromEntries(Object.entries(handbooks).map(([id, book]) => [id, book.shortTitle]));

let missing = 0;
const problem = (text) => {
  missing++;
  console.log(`  ${text}`);
};

const glossary = sharedGlossary();
const acronyms = mergeAcronyms(Object.keys(handbooks).map((handbook) => ({ handbook, page: loadReferences(handbook).acronymPage() })));
const out = new URL('src/content/shared/', root);
mkdirSync(out, { recursive: true });
const write = (name, title, body) => writeFileSync(new URL(`${name}.md`, out), `---\ntitle: ${title}\n---\n\n${body}\n`);
write('glossary', 'Glossary', glossaryMarkdown(glossary, names));
write('acronyms', 'Acronyms', acronymsMarkdown(acronyms, names));

const several = glossary.entries.filter((e) => e.definitions.length > 1).length;
console.log(`glossary: ${glossary.entries.length} terms, ${several} with more than one definition, and ${glossary.see.length} other names for them`);
for (const name of glossary.unknown) problem(`sources/glossary.json names "${name}", which is in no glossary`);
for (const entry of glossary.deadEnds) problem(`leads nowhere: ${entry} Name its entry under "same" in sources/glossary.json`);

console.log(`acronyms: ${acronyms.own.length} explained here, ${acronyms.glossary.length} by the glossary`);
for (const c of acronyms.conflicts) problem(`explained in two ways: ${c.heading}: "${c.texts.join('" and "')}"`);
for (const id of Object.keys(handbooks)) {
  const refs = loadReferences(id);
  const spelledOnly = refs.autoAcronyms().map((a) => `${a.abbr} = ${a.expansion}`);
  if (spelledOnly.length) console.log(`  ${id}: spelled out by the text but not explained: ${spelledOnly.join('; ')}`);
  for (const t of refs.unknownTerms) problem(`sources/glossary-links/${id}.json names "${t}", which is not in the glossary`);
  for (const w of refs.otherMeanings()) problem(`${id}: opens another meaning: ${w.abbr} (${w.slug}) is spelled out as "${w.expansion}" and opens "${w.opens}"`);
  for (const u of refs.unexplained()) problem(`${id}: unexplained: ${u.abbr} ×${u.count} (${u.slug}) …${u.context}…`);
}
if (process.argv.includes('--check') && missing) {
  console.error('Add each acronym to "entries", "ignore" or "notDefinitions" in sources/acronyms/, and correct each term.');
  process.exit(1);
}
