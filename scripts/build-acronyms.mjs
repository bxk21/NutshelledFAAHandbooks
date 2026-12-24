// Writes each handbook's acronym page, src/content/handbooks/<handbook>/acronyms.md,
// before every build. It is generated, not committed: the meanings come from
// the chapters, the glossary and sources/acronyms/, so a new edition's acronyms
// appear on it without anyone editing a list.
//   node scripts/build-acronyms.mjs           write the pages
//   node scripts/build-acronyms.mjs --check   also exit 1 when a chapter uses an acronym nothing explains,
//                                             opens another meaning than the one it spells out, or
//                                             sources/glossary-links/ names a term the glossary lacks
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { loadReferences } from '../src/lib/references.mjs';

const root = new URL('..', import.meta.url);
const handbooks = JSON.parse(readFileSync(new URL('sources/handbooks.json', root), 'utf8'));
const escapeMd = (t) => t.replace(/([\\`*_[\]<>])/g, '\\$1');
const sentence = (t) => `${t[0].toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? '' : '.'}`;
// "[:ADC](…): Air data computer", without repeating the letters after the term.
const listItem = ({ abbr, href, term }) => {
  const name = term.replace(/\s*\(([^)]*)\)$/, (all, inner) => (inner === abbr.replace('_', '') ? '' : all));
  return `- [:${escapeMd(abbr.replace('_', ''))}](${href})${name === abbr ? '' : `: ${escapeMd(name)}`}`;
};

let missing = 0;
for (const [id, book] of Object.entries(handbooks)) {
  if (!existsSync(new URL(`src/content/handbooks/${id}/`, root))) continue;
  const refs = loadReferences(id);
  const page = refs.acronymPage();
  const lines = [
    '---', 'title: "Acronyms"', `handbook: ${id}`, 'kind: acronyms', `edition: ${book.edition}`, `source: ${book.page}`, '---', '',
    `Acronyms used in the ${book.shortTitle}. The explanations here are this site’s own words, not the FAA’s; the ones the FAA glossary defines are listed at the end and open its definition.`, '',
  ];
  let letter = '';
  for (const a of page.own) {
    if (a.heading[0].toUpperCase() !== letter) lines.push(`## ${(letter = a.heading[0].toUpperCase())}`, '');
    lines.push(`### ${a.abbr.includes('_') ? a.abbr.replace(/_(.+)/, '<sub>$1</sub>') : escapeMd(a.abbr)} (${escapeMd(a.expansion)})`, '', escapeMd(a.text || sentence(a.expansion)), '');
  }
  if (page.glossary.length) {
    lines.push('## In the FAA glossary', '');
    for (const g of page.glossary) lines.push(listItem(g));
    lines.push('');
  }
  if (page.borrowed.length) {
    lines.push('## Explained in another handbook', '');
    for (const g of page.borrowed) lines.push(listItem(g));
    lines.push('');
  }
  writeFileSync(new URL(`src/content/handbooks/${id}/acronyms.md`, root), lines.join('\n'));

  const unknown = refs.unexplained();
  const wrong = refs.otherMeanings();
  missing += unknown.length + wrong.length + refs.unknownTerms.length;
  for (const t of refs.unknownTerms) console.log(`  sources/glossary-links/${id}.json names "${t}", which is not in the glossary`);
  console.log(`acronyms: ${id}: ${page.own.length} explained here, ${page.glossary.length} by the glossary, ${unknown.length} unexplained`);
  const spelledOnly = refs.autoAcronyms().map((a) => `${a.abbr} = ${a.expansion}`);
  if (spelledOnly.length) console.log(`  spelled out by the text but not explained: ${spelledOnly.join('; ')}`);
  for (const w of wrong) console.log(`  opens another meaning: ${w.abbr} (${w.slug}) is spelled out as "${w.expansion}" and opens "${w.opens}"`);
  for (const u of unknown) console.log(`  unexplained: ${u.abbr} ×${u.count} (${u.slug}) …${u.context}…`);
}
if (process.argv.includes('--check') && missing) {
  console.error('Add each acronym to "entries", "ignore" or "notDefinitions" in sources/acronyms/, and correct each term.');
  process.exit(1);
}
