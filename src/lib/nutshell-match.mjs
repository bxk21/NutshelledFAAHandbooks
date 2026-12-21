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

/**
 * Hash that opens the paragraph holding a figure. The start of the caption
 * keeps "Figure 4-1" from also matching "Figure 4-10".
 */
export function figureHash(number, caption) {
  return `#start=${normalize(`Figure ${number}. ${caption}`).slice(0, 40)}`;
}

/**
 * Resolves a Nutshell hash against a parsed page the way the patched Nutshell
 * does. Returns the element the bubble would show, or null.
 * `root` is any DOM-like node with querySelectorAll and textContent.
 */
export function resolveHash(root, hash) {
  const query = hash.replace(/^#/, '');
  const params = Object.fromEntries(query.split('&').filter((t) => t.includes('=')).map((t) => t.split('=')));
  if (!query.split('&')[0].includes('=')) {
    const wanted = normalize(query.split('&')[0]);
    for (const tag of HEADING_TAGS) {
      const exact = [...root.querySelectorAll(tag)].find((h) => normalize(h.textContent) === wanted);
      if (exact) return exact;
    }
    for (const tag of HEADING_TAGS) {
      const loose = [...root.querySelectorAll(tag)].find((h) => normalize(h.textContent).includes(wanted));
      if (loose) return loose;
    }
    return null;
  }
  if (params.start) {
    const wanted = normalize(decodeURIComponent(params.start));
    return [...root.querySelectorAll('p')].find((p) => normalize(p.textContent).includes(wanted)) ?? null;
  }
  return null;
}
