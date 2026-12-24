// Finds the chapters of a handbook the FAA publishes as one PDF. Each chapter
// opens with a title page set in Agency FB: "Chapter 6, Section I", then the
// title in large type and sometimes a subtitle. The page labels ("6-12", "G-4")
// say where the glossary is and where the last chapter ends. A book without
// labels is split by what is printed at the foot of its pages.
import { openPdf, readPage } from '../convert/pdf-layout.mjs';

const ROMAN = { I: 1, II: 2, III: 3 };

/** The parts of the book, from what openings() read. Exported for the tests. */
export function partsFrom(openings, labels) {
  const endOf = (from) => {
    const prefix = labels[from - 1].split('-')[0];
    let to = from;
    while (labels[to]?.startsWith(`${prefix}-`)) to++;
    return to;
  };
  return openings.map((o, i) => {
    const sameChapter = o.chapter !== undefined && openings[i + 1]?.chapter === o.chapter;
    const pages = [o.page, sameChapter ? openings[i + 1].page - 1 : endOf(o.page)];
    if (o.appendix) return { kind: 'appendix', appendix: o.appendix, title: o.title, pages };
    if (o.chapter === undefined) return { kind: 'glossary', title: 'Glossary', pages };
    const title = o.section ? `${o.title}, Section ${o.section}${o.subtitle ? `: ${o.subtitle}` : ''}` : o.title;
    return { kind: 'chapter', chapter: o.chapter, ...(o.section && { section: ROMAN[o.section] }), title, pages };
  });
}

/** The parts of a book whose every page says at its foot "Chapter 16, Mountain Weather 16-4". Exported for the tests. */
export function partsFromFooters(footers) {
  const parts = [];
  for (const [i, footer] of footers.entries()) {
    const [, word, at, title] = footer.match(/^(Chapter|Appendix) (\d+|[A-Z]), (.+?) (?:\d+|[A-Z])-\d+$/) ?? [];
    if (!word) continue; // the cover of a part
    const part = word === 'Chapter' ? { kind: 'chapter', chapter: Number(at) } : { kind: 'appendix', appendix: at };
    const last = parts.at(-1);
    if (last?.kind === part.kind && last.chapter === part.chapter && last.appendix === part.appendix) last.pages[1] = i + 1;
    else parts.push({ ...part, title, pages: [i + 1, i + 1] });
  }
  return parts;
}

async function footersOf(doc) {
  const footers = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    footers.push(items.filter((t) => t.str?.trim() && t.transform[5] < 50).sort((a, b) => a.transform[4] - b.transform[4])
      // A piece of a word stands right against the one before it: "Earth" + "’" + "s".
      .reduce((out, t, i, all) => out + (i && t.transform[4] - all[i - 1].transform[4] - all[i - 1].width > 1 ? ' ' : '') + t.str, '').replace(/\s+/g, ' ').trim());
  }
  return footers;
}

export async function splitBook(file) {
  const doc = await openPdf(file);
  let labels = await doc.getPageLabels();
  if (!labels) {
    const footers = await footersOf(doc);
    const parts = partsFromFooters(footers);
    if (parts.length) return parts;
    // The PHAK's appendices print only the page number: "A-1".
    if (!footers.some((f) => /^[A-Z]-1$/.test(f))) throw new Error('the PDF has no page labels or footers to split it by');
    labels = footers;
  }
  const openings = [];
  for (let n = 1; n <= doc.numPages; n++) {
    if (!/^(\d+|[A-Z])-\d+$/.test(labels[n - 1])) continue;
    const { runs } = await readPage(await doc.getPage(n));
    const text = (big) => runs.filter((r) => r.font.startsWith('AgencyFB') && (big ? r.size > 30 : r.size <= 30)).sort((a, b) => b.y - a.y || a.x - b.x).map((r) => r.str.trim()).join(' ').replace(/\s+/g, ' ');
    const title = text(true);
    if (!title) continue;
    const [, chapter, section, subtitle] = text(false).match(/^Chapter (\d+)(?:, Section (I+))?\s*(.*)$/) ?? [];
    const appendix = `${text(false)}\n${title}`.match(/^Appendix ([A-Z])\b/m)?.[1];
    if (chapter) openings.push({ page: n, chapter: Number(chapter), section, title, subtitle });
    // The Instrument Flying Handbook sets the letter in large type and the title in small, the PHAK the other way round.
    else if (appendix) openings.push({ page: n, appendix, title: title === `Appendix ${appendix}` ? text(false) : title });
    else if (title === 'Glossary') openings.push({ page: n });
  }
  return partsFrom(openings, labels);
}
