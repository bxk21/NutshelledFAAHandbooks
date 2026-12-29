# Design risks the prototype was built to answer

## 1. Can the FAA PDFs be converted cleanly?

Yes, for prose, headings, lists and figures. See [conversion.md](conversion.md) for the converter comparison and its known gaps. A table drawn as a figure stays an image; the few text tables of the first three handbooks are hand fixes, and the ruled tables of the Aviation Weather Handbook (AWH) are converted to real ones.

## 2. Repeated headings

Nutshell links to a section by its heading's text, so two headings that read the same make the second unreachable. The build fails on any such pair (`scripts/check-headings.mjs`), and on any `:` link that resolves to nothing. A repeat is fixed by qualifying one heading in `sources/fixes/`, which survives reconversion. The check caught the one real case, the glossary's V<sub>MC</sub> and VMC.

Nutshell's own heading search takes the first heading that *contains* the wanted text, so a link to "Pressure" could open "Atmospheric Pressure". The vendored copy (`src/vendor/nutshell.js`, marked `PATCH`) tries an exact match first, and for a figure link a paragraph that begins with the caption before one that repeats it. `src/lib/nutshell-match.mjs` reproduces the patched matching, and the build check runs it over the built pages, so the check and the browser agree on where every link lands.

## 3. Is calling `Nutshell.start()` on every search re-render safe?

No. Measured in `tests/nutshell-rerender.spec.ts`, each further `start()`:

1. adds another copy of Nutshell's stylesheet to the page;
2. replaces Nutshell's cached copy of *this page* with the HTML of whatever element it was given, so a figure link back into the chapter then reports "there's no paragraph that has the text";
3. resets its count of open bubbles while bubbles are still open, which breaks "close all".

It does not convert a link twice.

What the site does instead (`src/lib/search-results.ts`):

1. `start()` runs once, on the page's main content, when the page loads.
2. Search results are rendered outside Preact, keyed by page and section. A re-render keeps the elements of hits that are still there, moves them into the new order, and calls `Nutshell.convertLinksToExpandables()` on new hits only. A bubble the reader has open stays open while they keep typing.
3. A hit that drops out of the results has its open bubbles closed first, so the open count stays right.

### What a cleared cache costs

Opening a glossary term from a chapter downloads and sanitizes the whole glossary page: 132 KB over the wire, 676 KB once sanitized, about a third of a second on a desktop the first time, and nothing after that. Nutshell caches by full URL including the `#section`, so every glossary term would download the glossary again. The vendored copy caches by the page URL without the `#`, so any number of terms share one download, whichever handbook they are opened from.

The glossary page itself holds more than 1,100 headings and 2,700 links. Nutshell read the text of each heading and the color of each link right after changing the one before, which made the browser work out the whole page again every time: 7 seconds on a desktop. The vendored copy reads `textContent` and uses `currentColor`.

## Not answered yet

- Real phones: layout and tap targets were tested in Playwright's Pixel 7 emulation, not on a device.
