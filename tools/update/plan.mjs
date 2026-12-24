// Matches the parts the FAA lists today with the parts on the site.
// Chapters are matched by number and appendices by letter, so a retitled chapter keeps its address
// (and every link to it). A chapter the FAA dropped is never deleted
// automatically: a page misread would otherwise empty the site.

import { partName } from '../../src/lib/parts.mjs';

const slugify = (title) => title.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** @returns {{ candidates: object[], problems: string[] }} */
export function planChanges(book, live) {
  const problems = [];
  const same = (a, b) => a.kind === b.kind && a.chapter === b.chapter && a.section === b.section && a.appendix === b.appendix;
  const candidates = live.parts.map((l) => {
    const known = book.parts.find((p) => same(p, l));
    const slug = known?.slug ?? (l.kind === 'chapter' ? `${String(l.chapter).padStart(2, '0')}-${slugify(l.title)}` : l.kind === 'appendix' ? slugify(`appendix ${l.appendix} ${l.title}`) : l.kind);
    return { slug, kind: l.kind, chapter: l.chapter, title: l.title, pdf: l.pdf, ...(l.section && { section: l.section }), ...(l.appendix && { appendix: l.appendix }), ...(l.pages && { pages: l.pages }) };
  });
  for (const p of book.parts) {
    if (!live.parts.some((l) => same(p, l))) problems.push(`${partName(p)} is no longer listed on the FAA's page; it is still on the site.`);
  }
  if (!live.edition) problems.push('no edition number found on the FAA\'s page.');
  return { candidates, problems };
}
