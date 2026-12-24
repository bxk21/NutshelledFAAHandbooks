# Taking in a new edition

The FAA replaces handbook PDFs in place and now and then publishes a new edition. The site follows without anyone starting it.

## What runs by itself

`.github/workflows/update-handbooks.yml` runs every Monday, or on demand from the repository's Actions tab. It runs `npm run update`, which for each handbook in `sources/handbooks.json`:

1. reads the FAA's handbook page for the edition and today's list of chapters and appendices, and each one's page for its PDF (or, for a handbook or a set of appendices published as one PDF, finds the parts inside it);
2. downloads every PDF and compares its SHA-256 with the recorded one, since the FAA also changes a file without changing its address;
3. converts each new or changed part, with the hand fixes in `sources/fixes/` applied;
4. compares the result with the accepted measurements in `sources/conversion-baseline.json`;
5. puts a part that lost something back to the version already on the site;
6. runs the unit tests and the build (which fails on a repeated heading or a link that resolves nowhere) with the parts that are left. If that fails, it tries halves of them until it knows which part is at fault, puts that one back too, and keeps the rest.

If anything changed, the workflow commits to `main`, and Vercel deploys it. The acronym page and all links are generated at build time, so they follow the new text.

GitHub turns off a scheduled workflow after 60 days without a commit, so each run turns its own schedule on again. The token that can write to the repository is given only to the steps that clone, commit and report, never to the ones that run the site's dependencies.

## When it needs a person

The workflow opens an issue titled "Handbook update needs attention", or adds to the open one, when:

| Reported | Usual fix |
|---|---|
| a hand fix no longer matches | update or delete it in `sources/fixes/` |
| captions with no artwork, or figure numbers with no caption | the converter (`tools/convert/convert.mjs`) |
| text in an unknown font | map the font in `tools/convert/profiles.mjs` |
| a formula or table run into the text | a new hand fix |
| a footnote nothing refers to | `tools/convert/word-page.mjs`, or a hand fix |
| letters or words that did not reach the page | the converter, or the font in `tools/convert/profiles.mjs` |
| the site fails with a part that converted | the message names the test or the link; often a repeated heading, which a hand fix qualifies |
| words, headings or figures fell by more than a fifth | compare with the PDF; a real cut can be accepted |
| a chapter or appendix is no longer listed | decide whether to remove it; the site keeps it until then |
| an acronym nothing explains | an entry in `sources/acronyms/` (the update itself still goes out) |
| an acronym opens another meaning than the text spells out | the same, or `notDefinitions` there |
| a page of the PDF is in no chapter | `tools/update/split-book.mjs`, if the page belongs on the site |
| the FAA's page could not be read | `tools/update/faa-page.mjs` |

## Doing it by hand

```sh
npm run update -- --check    # what changed on faa.gov; writes nothing
npm run update               # convert what changed (needs a clean working tree)
npm run convert:all          # reconvert everything after changing the converter
npm run update -- --accept   # after reading the diff: record the conversions made here as the accepted ones
npm run update -- --accept ifh/10-ifr-flight   # or only this part
```

A chapter is matched by its number and an appendix by its letter, so one with a new title keeps its address and every link to it.
