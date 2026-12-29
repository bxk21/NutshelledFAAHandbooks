# Converting a handbook part

Conversion runs once per PDF on a developer machine, and its output is committed. Deploys never run it.

```sh
npm run fetch:pdfs                                  # downloads every PDF in sources/handbooks.json, checks its sha256
npm run convert -- phak 04-principles-of-flight     # writes src/content/handbooks/phak/… and public/figures/phak/…
npm run convert:all                                 # every part, after changing the converter
git diff                                            # the review of a reconversion
npm run build                                       # fails on a repeated heading or a Nutshell link that resolves nowhere
```

Each run also writes `tools/convert/out/<handbook>/<slug>.review.md` (not committed). It lists what a diff cannot show:

- every figure, with its crop method, size and whether a credit line was found next to it (a credited figure may not be public domain, so check it before publishing);
- captions with no artwork, and captions whose misprinted chapter number was corrected;
- table rows that were set as plain text and need a hand fix;
- repeated headings that were given their parent's name;
- text that landed neither in the reading flow nor in a figure;
- small pictures set inside a sentence (a chart symbol, a button), which are kept in the sentence;
- line-end hyphens that were kept, so each can be checked as a real hyphen;
- the hand fixes applied.

## Adding a part

1. Add it to `sources/handbooks.json`, with its PDF URL. Leave `sha256` empty for the first `fetch:pdfs`, then paste in the hash it prints.
2. Convert it, read the review file, and look at every figure.
3. Build. Fix anything `check-headings` and `npm run check:acronyms` report.
4. `npm run update -- --accept <handbook>/<slug>` records the conversion's measurements, which later editions are compared with ([updates.md](updates.md)). Without a name it accepts every part converted here since its page last changed.

A handbook published as one PDF (the IFH) has `onePdf` in `sources/handbooks.json`: the text of the link to it on the FAA's page. Where the link's text has the edition's letter in it, `*` stands for the letter. `tools/update/split-book.mjs` finds each chapter's pages from its title page and the PDF's page labels, or, in a PDF without labels (the AWH), from the "Chapter 16, Mountain Weather" at the foot of each page, and a chapter the FAA divides ("Chapter 6, Section I") becomes one part per section.

Pages in no chapter (the preface, the contents, an index, the AWH's feedback form) stay off the site. Any other page with text and no chapter is reported by the update. A title page over several chapters that also introduces them, as in Part 3 of the AWH, goes with the first of those chapters.

The handbook's `profile` names the page classifier in `tools/convert/profiles.mjs`. `faa-2col` fits the FAA's two-column handbook layout (PHAK and IFH): font sizes and weights decide the heading levels, and the page header, footer and page numbers are dropped. It recovers a subscript set by shrinking the letters only after V, C or L/D, since this layout changes size for other reasons too. A figure printed sideways is turned upright. `faa-1col` fits the Airplane Flying Handbook, which is laid out in one column in Word: it recovers every subscript that Word sets by shrinking the letters, and reads captions set over several centred lines. A handbook with another layout needs its own profile.

`faa-word` fits the Aviation Weather Handbook, one column made in Word with numbered headings. `tools/convert/word-page.mjs` reads what is particular to it:

- The number before a heading ("24.4.3.1") gives its level, and stays, so "Section 24.4.3.1" in the text can open it.
- A table is found from the lines drawn around its cells, and `tools/convert/tables.mjs` writes it as a Markdown table. Markdown has no merged cells, so a cell over several rows is repeated in each, and a heading over several columns goes in front of each column's own. A note over several rows and columns is written once. Lines stacked in a cell stay apart: a line that had room for the next word was ended on purpose. A table that runs over a page is joined, and a symbol in a cell is cut out as a picture.
- Coded weather reports keep their lines and their bold, in a `<pre class="coded">`. One that runs over a page is joined.
- Small italics between a figure and its caption (what to look at, and who the figure is from) join the caption.
- A footnote goes right under the paragraph or figure that refers to it. One that nothing refers to is reported.
- "Error! Reference source not found." is Word's, printed in the FAA's PDF. It is left out.

## Appendices

An appendix is a part with `"kind": "appendix"` and its letter in `"appendix"`, and its figures, tables and sections are numbered with that letter ("Figure C-1", "Section D.2.3"). The PHAK publishes its appendices as one PDF, which `split-book.mjs` divides by their title pages. The AFH has none. The converter treats an appendix differently from a chapter in a few ways:

- a list set in two columns without lines (an abbreviation and its meaning), or joined by a row of dots (a phrase and its shorthand), becomes a table, and what is drawn at the end of a dotted line becomes a picture in its cell, described by what it stands for;
- a title printed over a page of its own becomes a heading;
- a large picture without a caption is kept, and is described by the heading over it if it holds no text.

An appendix that only lists abbreviations is left without links, since each entry explains itself.

## What is measured

Each conversion writes `<slug>.measures.json` beside its review file. `tools/convert/quality.mjs` compares it with the accepted one in `sources/conversion-baseline.json`, and the weekly update refuses a part that newly has:

- letters of the running text that did not reach the page, or words left out of both text and figures;
- a caption without artwork, a gap in the figure numbers, or a figure cropped to a sliver;
- text in a font the profile does not know;
- a stacked fraction or a table run into the text, or a footnote nothing refers to;
- a fifth fewer words, headings or figures than before.

What it cannot see is text in the wrong order. Two columns read as one keep every letter, so skim a new chapter against its PDF.

## Hand fixes

A correction to the converted text goes in `sources/fixes/<handbook>/<slug>.json`, never into the Markdown, so it survives reconversion:

```json
[{ "why": "…", "find": "### V<sub>MC</sub>\n", "replace": "### V<sub>MC</sub> <ins>(minimum control airspeed)</ins>\n" }]
```

Put what the FAA did not print in `<ins>`, as here. The site shows it in a blue box, and a test fails without it ([our-words.md](our-words.md)).

The converter stops if a `find` matches anything other than exactly once, so a fix that stops applying after an FAA revision is caught rather than silently skipped.

## Repeated headings

Nutshell finds a section by its heading text, ignoring case and anything that is not a letter or digit. Two headings that read the same that way make the second unreachable, and nothing at runtime says so. `scripts/check-headings.mjs` fails the build on any such pair in a page, and on any `:` link whose target cannot be found. In chapters the converter gives the later heading its parent's name ("Instrument Check (Inclinometer)"), marked as this site's words. Anything left is qualified through a hand fix, as for the glossary's V<sub>MC</sub> and VMC.

## Tables and numbered sections

"Table 24-3" opens the table with its caption, and "Section 24.4" the section with that number. The build check follows both, as it does figures.

## Glossary links

`src/lib/rehype-faa-links.mjs` links the first use of each glossary term in every second-level section to its entry in the [shared glossary](glossary.md). Terms are matched on whole words, longest first, and an abbreviation of three or more capitals only in capitals. `sources/glossary-links/<handbook>.json` corrects that where a bubble would mislead:

- `skip` lists terms never to link, each with its reason: words too plain to be worth a bubble (aircraft, airplane), and terms whose glossary sense is not the one the chapters use (stress, station).
- `rules` links a term only in some places. `chapters` lists the chapters where it may link. `when` and `unless` are patterns, ignoring case, for the 80 characters on either side, with the term itself in `‹›`: `"unless": "in ‹front"` keeps "in front of" from opening the weather front.

Read a new chapter's links once. `scripts/links.test.mjs` holds the sentences that were once linked wrongly; add to it with each correction. `npm run check:acronyms` names any term in these files that the glossary no longer has.

The AWH has no glossary, so its text links the PHAK's terms.

## Why this converter

Two converters were compared on PHAK chapter 4 (10 pages, three heading levels, eight figures, one table drawn as a figure).

| | `@opendocsg/pdf2md` | custom, on `pdfjs-dist` page layout |
|---|---|---|
| Paragraphs | merged across breaks | kept |
| Third-level headings | rendered as bold text | kept as headings (22 in all) |
| Figure labels | turned into headings, or dumped into the text | kept inside the figure |
| Figures | none | eight WebP images, cropped and trimmed, with captions |
| Hyphens | dropped one that was real | joins line-end breaks, keeps real hyphens, lists both for review |
| Hidden text | included a stray "Figure 2-8." layer | reported as leftover, kept out of the page |

Docling (IBM's PDF-to-Markdown model) was the other candidate. It is Python, and the agent that built this prototype is not allowed to run Python on its machine, so it would have had to run in a GitHub Actions job. It was not tried: the custom converter already gave correct structure on the test chapter, and keeping conversion in Node means one toolchain for the whole repo. If a later chapter defeats the layout approach, Docling in an Actions job is the fallback.

The custom converter's known gaps:

- A table drawn as a figure (Figure 4-3, the standard atmosphere) stays an image. The words in it are indexed for search, its numbers are not.
- The few tables and stacked fractions set as text come out scrambled. The converter reports them, and hand fixes turn them into Markdown tables and one-line formulas.
- Lists lettered a, b, c become numbered lists shown with letters.
