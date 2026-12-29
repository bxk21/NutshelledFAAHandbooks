# Nutshelled FAA Handbooks

The FAA handbooks (Pilot's Handbook of Aeronautical Knowledge, Airplane Flying Handbook, and others) as a fast, searchable static site. Glossary terms, cross-references and search results expand in place using [Nutshell](https://ncase.me/nutshell/).

Built for touchscreens first, with light and dark themes, and hosted free as a static site. It remembers where you stopped reading, and can save everything for offline use.

## What is in it

Every chapter and appendix of four handbooks, one glossary made of the three they print, and one acronym page written for this site. It is online at <https://nutshelled-faa-handbooks.vercel.app/>.

| Handbook | Edition | Source |
|---|---|---|
| Pilot's Handbook of Aeronautical Knowledge (PHAK) | FAA-H-8083-25C | [faa.gov](https://www.faa.gov/regulations_policies/handbooks_manuals/aviation/phak) |
| Airplane Flying Handbook (AFH) | FAA-H-8083-3C | [faa.gov](https://www.faa.gov/regulations_policies/handbooks_manuals/aviation/airplane_handbook) |
| Instrument Flying Handbook (IFH) | FAA-H-8083-15B | [faa.gov](https://www.faa.gov/regulations_policies/handbooks_manuals/aviation) |
| Aviation Weather Handbook (AWH) | FAA-H-8083-28B | [faa.gov](https://www.faa.gov/regulationspolicies/handbooksmanuals/aviation/faa-h-8083-28-aviation-weather-handbook) |

`sources/handbooks.json` records the PDF URL, SHA-256 and retrieval date of every part converted. The FAA handbooks are U.S. government works. A few figures in the Aviation Weather Handbook come from someone else, such as the University Corporation for Atmospheric Research and two journal papers. They are shown with the credit the FAA prints, in the caption, in a footnote under the figure or in the picture itself. The converter lists every credit it finds for review.

Whatever this site adds to the FAA's text or corrects in it is in a blue box: [docs/our-words.md](docs/our-words.md).

### Order of conversion

Beginners first: the PHAK and the AFH, then the IFH, then the AWH.

## Working on it

Needs Node 22.12 or later (`.nvmrc` pins 24).

```sh
npm install
npm run dev            # http://localhost:4321; search is not available in dev
npm run build          # site, heading check, search index and offline file list, into dist/
npm run preview        # serve dist/, search included
npm test               # unit tests: links, headings, acronyms, updates
npm run test:e2e       # browser tests, desktop and phone (run `npm run build` first; `npx playwright install chromium` once)
npm run screenshots    # phone and desktop screenshots, light and dark, into test-results/
```

Converting a handbook part, and how to fix what the converter gets wrong: [docs/conversion.md](docs/conversion.md). How new FAA editions are taken in automatically: [docs/updates.md](docs/updates.md). How the shared glossary is made: [docs/glossary.md](docs/glossary.md), and which of its entries could say more: [docs/glossary-review.md](docs/glossary-review.md). How acronyms are found and explained: [docs/acronyms.md](docs/acronyms.md). How places are remembered and the site is saved for offline use: [docs/offline.md](docs/offline.md). Why the site uses Nutshell the way it does: [docs/risks.md](docs/risks.md).

### How it fits together

- **Content**: Markdown per chapter in `src/content/handbooks/`, converted once from the FAA PDFs and committed. Figures are WebP in `public/figures/`.
- **Pages**: [Astro](https://astro.build/). A rehype plugin (`src/lib/rehype-faa-links.mjs`) turns references to figures, tables, sections, chapters and appendices and the first use of each glossary term and acronym into Nutshell links. Another (`src/lib/rehype-section-links.mjs`) makes each heading a link to its own section.
- **Search**: [Pagefind](https://pagefind.app/) builds a chunked static index after the site is built. One Preact component runs the search box; results are rendered outside Preact so Nutshell can expand them in place. The search is in the address, over the page it was made on: [docs/addresses.md](docs/addresses.md).
- **Nutshell**: a vendored copy of v1.0.8 in `src/vendor/`, with seven small patches marked `PATCH`. Nutshell is by Nicky Case and is public domain (CC0, see `src/vendor/NUTSHELL-LICENSE`).
- **Icon**: `public/icon.svg`. After changing it, `node tools/icons.mjs` makes the other two formats of it.

## Deploying

Both hosts below are free for a site like this. Neither needs an account until you set one up.

**Vercel (Hobby)**

1. Sign in at vercel.com with GitHub and choose Add New, then Project.
2. Import this repository. `vercel.json` sets the build command (`npm run build`), the output directory (`dist`) and clean URLs, so leave the defaults.
3. Deploy. Every push to `main` then deploys, and every pull request gets a preview link.

**Cloudflare Pages**

1. In the Cloudflare dashboard choose Workers & Pages, then Create, then Pages, then Connect to Git, and pick this repository.
2. Set the build command to `npm run build` and the output directory to `dist`. Pages reads the Node version from `.nvmrc`.
3. Save and deploy. Pages serves `/glossary` from `glossary.html`, and reads the redirects in `public/_redirects`, without further setup.
