# Nutshelled FAA Handbooks

The FAA handbooks (Pilot's Handbook of Aeronautical Knowledge, Airplane Flying Handbook, and others) as a fast, searchable static site. Glossary terms, cross-references and search results expand in place using [Nutshell](https://ncase.me/nutshell/).

Built for touchscreens first, with light and dark themes, and hosted free as a static site.

## What is in it

A prototype: one chapter and the glossary of the Pilot's Handbook of Aeronautical Knowledge.

| Handbook | Edition | Source |
|---|---|---|
| Pilot's Handbook of Aeronautical Knowledge (PHAK) | FAA-H-8083-25C | [faa.gov](https://www.faa.gov/regulations_policies/handbooks_manuals/aviation/phak) |

`sources/handbooks.json` records the PDF URL, SHA-256 and retrieval date of every part converted. The FAA handbooks are U.S. government works. Some figures carry a credit line to a third party; the converter lists those for review, and they need checking before publishing.

### Order of conversion

Beginners first:

1. The rest of the PHAK, in the order a student pilot meets the chapters in ground school.
2. The Airplane Flying Handbook.
3. The Instrument Flying Handbook and the Aviation Weather Handbook.

## Working on it

Needs Node 22.12 or later (`.nvmrc` pins 24).

```sh
npm install
npm run dev            # http://localhost:4321; search is not available in dev
npm run build          # site, heading check and search index, into dist/
npm run preview        # serve dist/, search included
npm test               # unit tests for the link and heading checks
npm run test:e2e       # browser tests, desktop and phone (run `npm run build` first; `npx playwright install chromium` once)
npm run screenshots    # phone and desktop screenshots, light and dark, into test-results/
```

Converting a handbook part, and how to fix what the converter gets wrong: [docs/conversion.md](docs/conversion.md). Why the site uses Nutshell the way it does: [docs/risks.md](docs/risks.md).

### How it fits together

- **Content**: Markdown per chapter in `src/content/handbooks/`, converted once from the FAA PDFs and committed. Figures are WebP in `public/figures/`.
- **Pages**: [Astro](https://astro.build/). A rehype plugin (`src/lib/rehype-faa-links.mjs`) turns figure references and the first use of each glossary term into Nutshell links.
- **Search**: [Pagefind](https://pagefind.app/) builds a chunked static index after the site is built. One Preact component runs the search box; results are rendered outside Preact so Nutshell can expand them in place.
- **Nutshell**: a vendored copy of v1.0.8 in `src/vendor/`, with two small patches marked `PATCH`. Nutshell is by Nicky Case and is public domain (CC0, see `src/vendor/NUTSHELL-LICENSE`).

## Deploying

Both hosts below are free for a site like this. Neither needs an account until you set one up.

**Vercel (Hobby)**

1. Sign in at vercel.com with GitHub and choose Add New, then Project.
2. Import this repository. `vercel.json` sets the build command (`npm run build`), the output directory (`dist`) and clean URLs, so leave the defaults.
3. Deploy. Every push to `main` then deploys, and every pull request gets a preview link.

**Cloudflare Pages**

1. In the Cloudflare dashboard choose Workers & Pages, then Create, then Pages, then Connect to Git, and pick this repository.
2. Set the build command to `npm run build` and the output directory to `dist`. Pages reads the Node version from `.nvmrc`.
3. Save and deploy. Pages serves `/phak/glossary` from `glossary.html` without further setup.
