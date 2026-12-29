# Offline use and remembered places

Both are switches in the Options panel, which opens from the header of every page (`src/components/Options.astro`). Neither sends anything anywhere: what they keep is in the reader's browser.

## Remember where I was

On unless turned off (`src/lib/resume.ts`). Each chapter's place is kept in `localStorage` as a heading, the number of blocks after it, and how far through that block, so it still fits after the screen is turned or the window resized. A link to a section goes to the section instead, and the place already kept stays until the reader has read on a screen's height from there, so looking something up does not lose it. The home page lists the last three places. Turning it off deletes them all.

## Save everything for offline use

Off unless turned on. Until then no service worker is registered, and the site works as it does without the option.

1. The build's last step (`scripts/build-offline.mjs`) lists every file, with a hash of its content and its size, in `dist/offline.json`.
2. `src/lib/offline.ts` downloads them into the browser's cache, six at a time. The page does this rather than the service worker, which browsers stop after a few minutes. A download cut off by following a link, closing the tab or losing the connection carries on at the next page, or when the connection is back.
3. `public/sw.js` answers from the saved copy first, and asks the network only for what is not in it.
4. When a page opens more than six hours after the last check, the list is fetched again and only the files with a new hash are downloaded. A reader sees a changed page the next time they open it.

Turning it off deletes the copy and removes the service worker.

### What it costs

About 108 MB and 1,800 requests for each reader who turns it on, nearly all of it figures. That counts toward the free plan's monthly limits on the host.

### Trying it

`npm run build && npm run preview`: `npm run dev` has no list of files. `tests/offline.spec.ts` saves the whole site, disconnects, and reads and searches it.

It has been tested in desktop Chromium only, so try it on a real iPhone or iPad before relying on it there. Safari [deletes](https://webkit.org/tracking-prevention/) everything a site has saved, remembered places included, after seven days without a tap or key press on the site. A site added to the home screen is exempt, but its storage is separate from Safari's, so the option has to be turned on there.
