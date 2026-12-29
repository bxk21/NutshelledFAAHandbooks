# Nutshelled FAA Handbooks

[README.md](README.md) says what the site is, how to work on it and where each part is explained.

## Rules

- **Whatever departs from the FAA's documents or adds to them is marked.** On a page of handbook text, the glossary or the acronyms, words the FAA did not print go in `<ins>`, which shows them in a light blue box (dark blue in the dark theme) with a thin rounded border. That holds for corrections, notes, explanations, words added to a heading, and anything a new feature writes there. How, and what does not need it: [docs/our-words.md](docs/our-words.md).
- **Never change the FAA's words without a reason**, not even their capitals. A correction goes in `sources/fixes/`, never into the converted Markdown.
- **Box only the part that is ours**, down to the letters: `Meso<ins>s</ins>phere`. A heading boxed whole no longer looks like a heading.
- **The box is the label.** Don't write "Site note:" or the like in front of our words.
- **The handbooks named after a glossary definition, (PHAK, AFH), are not boxed.** Each links to that term in the handbook's own glossary (`/phak/glossary`). Everything else on the site that links to a term links to the shared `/glossary`.
- **A term can be found by each of its names**, the written one and the letters or symbol, both in the A to Z list and in search. The full entry is under the written name, and the letters or symbol have a heading that opens it. No entry says only "See ...". How: [docs/glossary.md](docs/glossary.md).
- **Search leaves out entries that are only a link to another one.** A search for the letters or symbol finds the full entry.
- **Say what a symbol's letters stand for, in words that match them** (V<sub>NE</sub>: **V**elocity to **N**ever **E**xceed), where a source supports it. They go in the line of the heading, in parentheses with only the words boxed, after the FAA's own meaning if there is one. Where no source has a word, as with the A in V<sub>A</sub>, don't make one up: a sentence under the heading says so. All of this holds for "V<sub>1</sub> (Takeoff decision speed)" and for "Takeoff decision speed (V<sub>1</sub>)".
- **A bubble starts with the heading of the section it shows**, with its subscripts, boxes and what a symbol's letters stand for, as on the page. The heading is the link to that section, so there is no "from" line, except on a figure or a table, which has no heading.
- **No icon beside a heading** to say that it is a link.
- **Ctrl+F (⌘F on a Mac) goes to the site's search box.** Pressed again there, it opens the browser's own.
