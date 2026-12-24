# Acronyms and links between entries

Every acronym in the chapters and appendices opens its explanation the first time each second-level section uses it. `src/lib/acronyms.mjs` finds them and `src/lib/references.mjs` decides what each one means:

1. the meaning whose pattern under `contexts` fits the words around it;
2. otherwise the meaning this chapter spells out ("glideslope (GS)" in chapter 14, "groundspeed (GS)" in chapter 16);
3. otherwise, inside the glossary, the glossary's own "Term (ABC)" entry;
4. otherwise the first entry for it in `sources/acronyms/<handbook>.json`;
5. otherwise the FAA glossary's "Term (ABC)" entry, which also comes before an entry inherited from another handbook's list: LOC is a localizer in the Instrument Flying Handbook (IFH), whatever the PHAK means by it;
6. otherwise what another handbook says, when this one's list `extends` it: the Airplane Flying Handbook (AFH) opens the PHAK's glossary or acronym page, unless it spells the letters out as something else. The Aviation Weather Handbook (AWH), which has no glossary, does the same;
7. otherwise the words the handbook spells it out with anywhere.

If the glossary defines that meaning, the link opens the glossary. If not, it opens the handbook's acronym page, which `scripts/build-acronyms.mjs` generates before every build. The explanations on that page are this site's words, not the FAA's, and the page says so.

Sample weather reports and other coded lines are left alone, as is anything set as code. So are the appendices that list abbreviations, and the table of clearance shorthand in the IFH: each entry explains itself, and its letters often mean something else in the chapters.

## Where an entry leads

Glossary and acronym entries link the terms they use, and end with "Read more": up to three chapter sections, chosen by a heading that names the term, then by how often the section uses it. A word used in many sections gets only the ones that name it. Figures, chapters and appendices named in the text open too, in any chapter.

## Adding one

`npm run check:acronyms` lists acronyms nothing explains, and those that open something else than what the text spells out beside them, such as "infrared (IR)" opening another handbook's military training route. Add each to `sources/acronyms/<handbook>.json`:

- `entries`: `[acronym, what it stands for, one or two sentences]`. For two meanings, add two entries, the usual one first. Write a subscript with an underscore: `V_NE`.
- `contexts`: for an acronym the numbered rules above get wrong in places. `"LOC": { "localizer": "GPS|VOR" }` opens the localizer entry where the 80 characters on either side fit the pattern. Case matters, and the acronym itself is in `‹›`.
- an entry with an empty explanation opens the glossary entry of that name.
- `ignore`: place names, form numbers, chart codes and other capitals that are not acronyms.
- `notDefinitions`: bracketed letters the check takes for an abbreviation of the words before them, and that are not: `"TAS": "traveling at 120 knots"`.
- `glossary.notAbbreviations`: glossary headings whose parenthesis is not an abbreviation of the term.
- `misprints`: subscripts the FAA misprinted (V<sub>N0</sub> for V<sub>NO</sub>), or set as plain capitals (VSO for V<sub>S0</sub>).
- `extends`: another handbook whose entries and `ignore` list apply too. Only the entries this handbook's chapters use are repeated on its acronym page.
- `sameInBase`: acronyms this handbook spells a little differently but means the same by.
