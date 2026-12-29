// How Nutshell (src/vendor/nutshell.js, patched) finds what a link points at.
// The build, the heading check and the search box all go through these
// helpers, so a link is only ever written in a form the check has proven
// resolves.

const HEADING_TAGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

/** Nutshell compares text with case and everything but a-z0-9 removed. */
export function normalize(text) {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Hash that opens the section under a heading. Only letters and digits: Nutshell
 * does not URL-decode heading links, so "%20" would be matched as "20".
 */
export function sectionHash(headingText) {
  return `#${headingText.replace(/[^A-Za-z0-9]/g, '')}`;
}

/** The id Astro gives a heading, for a plain link to it. check-headings.mjs checks that each such link arrives. */
export const headingId = (headingText) => headingText.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}_ -]/gu, '').replace(/ /g, '-');

/**
 * Hash that opens the paragraph holding a figure. The start of the caption
 * keeps "Figure 4-1" from also matching "Figure 4-10".
 */
export function figureHash(number, caption) {
  return `#start=${normalize(`Figure ${number}. ${caption}`).slice(0, 40)}`;
}

/** Hash that opens a table: the paragraph with its caption and what follows, `length` blocks in all. */
export function tableHash(caption, length) {
  return `#start=${normalize(caption).slice(0, 40)}&length=${length}`;
}

/**
 * Resolves Nutshell hashes against a parsed page the way the patched Nutshell
 * does. Returns a function from a hash to the element the bubble would show,
 * or null. It reads the page's text once, so the page must not change after.
 * `root` is any DOM-like node with querySelectorAll and textContent.
 */
export function resolver(root) {
  const read = (tag) => [...root.querySelectorAll(tag)].map((el) => ({ el, text: normalize(el.textContent) }));
  let headings;
  let paragraphs;
  return (hash) => {
    const query = hash.replace(/^#/, '');
    const params = Object.fromEntries(query.split('&').filter((t) => t.includes('=')).map((t) => t.split('=')));
    if (!query.split('&')[0].includes('=')) {
      const wanted = normalize(query.split('&')[0]);
      headings ??= HEADING_TAGS.flatMap(read);
      return (headings.find((h) => h.text === wanted) ?? headings.find((h) => h.text.includes(wanted)))?.el ?? null;
    }
    if (params.start) {
      const wanted = normalize(decodeURIComponent(params.start));
      paragraphs ??= read('p');
      return (paragraphs.find((p) => p.text.startsWith(wanted)) ?? paragraphs.find((p) => p.text.includes(wanted)))?.el ?? null;
    }
    return null;
  };
}

/** What one hash opens in `root`. */
export const resolveHash = (root, hash) => resolver(root)(hash);
