# What the address says

## Search

`/phak/05-aerodynamics-of-flight?search=lift&handbook=PHAK` is the search for "lift" in the PHAK, made on that chapter. The results cover the page, which stays loaded under them (`src/lib/search-url.ts`).

1. The first results add one step to the history. Typing more changes that step, so one Back closes the search, with nothing to load and the page where it was.
2. Clearing the box, Escape and "Back to the page" go back that one step. Where the search was opened from a link, there is no page to go back to, and they take the search out of the address instead.
3. "Open in chapter" on a section of the page under the results goes there without loading. Back from any result lists the results again, scrolled to where they were.

A page of this site is the same whatever follows the `?`, so Nutshell (patch 7) and the offline copy both ignore it.

## Sections

Each heading is a link to its own section. A click puts the section in the address and copies the link. A bubble starts with the heading of the section it shows, and there the same link opens the section in its own page. A figure or a table has no heading, so its bubble says "from" and the address.

While the reader scrolls, the address follows the section at the top of the screen (`src/lib/sections.ts`), so it can be copied or bookmarked at any time. This replaces the address and adds nothing to the history. A section near the end of a page may be too close to the end to reach the top; a link to one is left as it is while the page is at its end.

A section in the address and the remembered place do not compete: see [offline.md](offline.md#remember-where-i-was).
