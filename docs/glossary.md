# The shared glossary

Three handbooks print a glossary, and most of their terms are in two or three of them. The site has one page instead, `/glossary`, written before every build by `scripts/build-lists.mjs` from the three converted glossaries. `/acronyms` is made the same way (see [acronyms.md](acronyms.md)). Neither page is committed.

The old addresses (`/phak/glossary`, `/ifh/acronyms`) redirect to the new pages, in `vercel.json` for Vercel and `public/_redirects` for Cloudflare.

## How entries are merged

- A term in several handbooks is one entry. After each definition is the handbook it comes from.
- Definitions that differ by a word or two are shown once, in the words of the first handbook that has them: PHAK, then AFH, then IFH. Definitions that differ more, or have another number in them, are all shown.
- V<sub>MC</sub> (minimum control speed) and VMC (visual conditions) are two entries: a subscript counts as part of the name.

`src/lib/shared-lists.mjs` does the merging for both the page and the links to it.

## Correcting it

`sources/glossary.json` holds what the merge cannot know:

- `same` lists headings that name one term, the one to show first: `["Wing", "Wings"]`. A definition that only says "See" the other name is then left out.
- `notes` holds site notes: this site's own words, shown under the FAA's definitions in a [blue box](our-words.md). Use one where the FAA's definition is wrong or does not tell a term from its neighbor. [glossary-review.md](glossary-review.md) lists the entries that need one.

Write a subscript with an underscore in both: `V_X`.

Fix a misprint in the definition itself in `sources/fixes/<handbook>/glossary.json`, as for any chapter. `npm run check:acronyms` names any heading in `sources/glossary.json` that no glossary has.

## Links

Each handbook links only the terms of its own glossary, by its own rules in `sources/glossary-links/`, because those rules were written for its own definitions. The links all open the shared page. On that page, each definition is linked the way the handbook it comes from links its text, and "Read more" lists sections from all the handbooks.

## Subscripts

V<sub>X</sub> is written with a real subscript everywhere, and typing `VX` finds it.

The search index keeps plain text, which is why `VX` works. To show the subscript again, `scripts/build-subscripts.mjs` lists the symbols of each section in `dist/subscripts.json`, and the results use that list. A symbol that a section also uses without the subscript, such as VMC, stays plain in the results, since the plain text does not say which one it was.

Where the FAA itself printed plain capitals (VSO, L/DMAX), the subscript is a correction in `sources/fixes/`. `scripts/shared-lists.test.mjs` fails when a new edition brings back a plain one.
