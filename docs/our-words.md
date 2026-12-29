# Whose words they are

A reader must be able to tell what the FAA printed from what this site wrote. Everything this site adds to the FAA's text, or changes in it, is in a blue box: light blue with a darker border, or dark blue with a lighter border in the dark theme. The line under each page's title says so.

The box is the HTML element `<ins>`, styled in `src/styles/global.css`. It is an element and not a class because Nutshell strips classes, ids and styles from what it opens in a bubble. Around a word it is a small box in the sentence. Around whole paragraphs, with a blank line after `<ins>` and before `</ins>`, it is one box for all of them.

The plan is to turn this around later: the FAA's text less prominent, in a light brown square (dark brown in the dark theme), and this site's words as the main text.

## What is marked

| Words | Marked by |
|---|---|
| A correction of something the FAA misprinted, a missing subscript included | `<ins>` in the `replace` of the fix, in `sources/fixes/` |
| What a repeated heading is given to tell it from the first: "Instrument Check (Inclinometer)" | the converter, or `<ins>` in a fix |
| A figure number that the FAA printed with the wrong chapter | the converter |
| Explanations, what a symbol's letters stand for, and lines that lead from one name to another, in the glossary | `src/lib/shared-lists.mjs` |
| The explanations on the acronym page | `src/lib/shared-lists.mjs` |
| "Read more" | `src/lib/rehype-faa-links.mjs` |

Mark only what differs, not the sentence or the heading around it: `Meso<ins>s</ins>phere`. A heading boxed whole no longer looks like one.

## What is not

- **Layout.** A formula on one line instead of a stacked fraction, a table made of tabbed columns, a cell repeated because Markdown has no merged ones: the words are the FAA's.
- **Links.** The dotted underline adds no words.
- **The handbooks named after each definition** in the glossary, which say where the FAA's words are from.
- **The site around the text**: the header, the search, the home page, the line under a title.
- **What was left out**, such as "Error! Reference source not found." There is nothing to put a box around. The fix's `why` or [conversion.md](conversion.md) records it.
- **Search results and the home page's "Continue reading"**, which keep plain text.

## How it is checked

`scripts/our-words.test.mjs` fails when a fix adds letters or a subscript that its `find` does not have, outside `<ins>`. If the FAA did print them and the converter could not read them, such as letters drawn as pictures, say where in the fix's `official`.
