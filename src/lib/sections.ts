// The #section part of the address: finding what it points at, keeping it on
// the section being read, and copying a link to a section.
import { resolveHash } from './nutshell-match.mjs';
import { showNote } from './note';
import { isSearching } from './search-url';

const byId = (hash: string) => document.getElementById(decodeURIComponent(hash.slice(1)));

/** What a hash points at: an id, or a section as Nutshell's links write it (#GroundEffect). */
export function targetOf(hash: string): Element | null {
  const content = document.getElementById('content');
  if (hash.length < 2 || !content) return null;
  return byId(hash) ?? resolveHash(content, hash);
}

/** The browser finds an id by itself, but not a section written Nutshell's way. */
export function land() {
  const { hash } = location;
  if (hash.length > 1 && !byId(hash)) targetOf(hash)?.scrollIntoView();
}

/** Puts the section at the top of the screen in the address, without adding to the history. */
export function showInAddress(headingId: string) {
  if (isSearching()) return;
  const url = new URL(location.href);
  url.hash = headingId;
  if (url.href === location.href) return;
  // A link stays as it was opened while its target is where the jump put it:
  // at the top, or lower down where the page ends too soon to scroll that far.
  const top = targetOf(location.hash)?.getBoundingClientRect().top;
  const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
  if (top !== undefined && (Math.abs(top) < 2 || (atEnd && top > 0 && top < innerHeight))) return;
  history.replaceState(history.state, '', url);
}

/** A heading is a link to itself (rehype-section-links.mjs); a click also copies that link. */
export function copySectionLinks() {
  document.querySelector('#content > article')?.addEventListener('click', async (e) => {
    if (!(e instanceof MouseEvent) || e.ctrlKey || e.metaKey || e.shiftKey || !(e.target instanceof Element)) return;
    const link = e.target.closest<HTMLAnchorElement>(':is(article, .see) > :is(h2, h3, h4, h5, h6) > a');
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.href);
      showNote('Link to this section copied.');
    } catch {} // not allowed: the link is in the address bar all the same
  });
}
