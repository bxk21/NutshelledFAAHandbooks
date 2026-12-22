# Taking in a new edition

The FAA replaces handbook PDFs in place and now and then publishes a new edition. The site follows without anyone starting it.

## What runs by itself

`.github/workflows/update-handbooks.yml` runs every Monday, or on demand from the repository's Actions tab. It runs `npm run update`, which for each handbook in `sources/handbooks.json`:

1. reads the FAA's handbook page for the edition and today's list of chapters, and each chapter's page for its PDF;
2. downloads every PDF and compares its SHA-256 with the recorded one, since the FAA also changes a file without changing its address;
3. converts each new or changed part, with the hand fixes in `sources/fixes/` applied;
4. compares the result with the accepted measurements in `sources/conversion-baseline.json`;
5. keeps a part that lost nothing, and puts a part that did back to the version already on the site.

If anything changed, the workflow then runs the unit tests and the build (which fails on a repeated heading or a link that resolves nowhere), commits to `main`, and deploys it with `.github/workflows/deploy.yml`. The acronym page and all links are generated at build time, so they follow the new text.

## When it needs a person

The workflow opens an issue titled "Handbook update needs attention", or adds to the open one, when:

| Reported | Usual fix |
|---|---|
| a hand fix no longer matches | update or delete it in `sources/fixes/` |
| captions with no artwork, or figure numbers with no caption | the converter (`tools/convert/convert.mjs`) |
| text in an unknown font | map the font in `tools/convert/profiles.mjs` |
| a formula or table run into the text | a new hand fix |
| words, headings or figures fell by more than a fifth | compare with the PDF; a real cut can be accepted |
| a chapter is no longer listed | decide whether to remove it; the site keeps it until then |
| an acronym nothing explains | an entry in `sources/acronyms/` (the update itself still goes out) |
| the FAA's page could not be read | `tools/update/faa-page.mjs` |

## Doing it by hand

```sh
npm run update -- --check    # what changed on faa.gov; writes nothing
npm run update               # convert what changed (needs a clean working tree)
npm run convert:all          # reconvert everything after changing the converter
npm run update -- --accept   # after reading the diff: record these conversions as the accepted ones
```

A chapter is matched by its number, so a retitled chapter keeps its address and every link to it.
