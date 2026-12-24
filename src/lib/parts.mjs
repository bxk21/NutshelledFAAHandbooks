// What a handbook is made of, and the numbers the FAA gives its pieces. The
// converter, the update script, the links and the pages all read this.

/** A figure's or table's number: "24-3", or "C-1" in an appendix. For use inside other patterns. */
export const LABEL = String.raw`(?:\d+|[A-Z])-\d+`;

/** A section's number: "24.3.1", or "D.2.3" in an appendix. */
export const SECTION = String.raw`(?:\d+|[A-Z])(?:\.\d+)+`;

/** The number some handbooks put before a heading: "24.3.1 ASOS". */
export const NUMBER_RE = new RegExp(`^(${SECTION}) `);

const RANK = { chapter: 0, appendix: 1, glossary: 2, acronyms: 3 };

/** The order of a book: chapters and their sections, appendices, glossary, acronyms. */
export function bookOrder(a, b) {
  return (RANK[a.kind] ?? 0) - (RANK[b.kind] ?? 0)
    || (a.chapter ?? 0) - (b.chapter ?? 0)
    || (a.section ?? 0) - (b.section ?? 0)
    || (a.appendix ?? '').localeCompare(b.appendix ?? '');
}

/**
 * "Chapter 4: Principles of Flight", "Appendix C: Airport Signs and Markings", or the title alone.
 * @param {{ kind: string, chapter?: number, appendix?: string, title: string }} part
 */
export function partName({ kind, chapter, appendix, title }) {
  return kind === 'chapter' ? `Chapter ${chapter}: ${title}` : kind === 'appendix' ? `Appendix ${appendix}: ${title}` : title;
}

/** An appendix that is only a list of abbreviations: each entry explains itself, so nothing in it is linked. */
export const isWordList = (part) => part.kind === 'appendix' && /\b(Abbreviations|Acronyms)\b/.test(part.title);

/** A part's text without a table of shorthand, whose letters explain themselves and mean something else in the rest of the book. */
export const withoutShorthand = (part) => (part.kind === 'appendix' && /\bShorthand\b/.test(part.title) ? part.markdown.replace(/^\|.*$/gm, '') : part.markdown);
