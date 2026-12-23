// Finds the chapters of a handbook the FAA publishes as one PDF. Each chapter
// opens with a title page set in Agency FB: "Chapter 6, Section I", then the
// title in large type and sometimes a subtitle. The page labels ("6-12", "G-4")
// say where the glossary is and where the last chapter ends.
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
    const sameChapter = openings[i + 1]?.chapter === o.chapter && o.chapter !== undefined;
    const pages = [o.page, sameChapter ? openings[i + 1].page - 1 : endOf(o.page)];
    if (o.chapter === undefined) return { kind: 'glossary', title: 'Glossary', pages };
    const title = o.section ? `${o.title}, Section ${o.section}${o.subtitle ? `: ${o.subtitle}` : ''}` : o.title;
    return { kind: 'chapter', chapter: o.chapter, ...(o.section && { section: ROMAN[o.section] }), title, pages };
  });
}

export async function splitBook(file) {
  const doc = await openPdf(file);
  const labels = await doc.getPageLabels();
  if (!labels) throw new Error('the PDF has no page labels to split it by');
  const openings = [];
  for (let n = 1; n <= doc.numPages; n++) {
    if (!/^(\d+|G)-\d+$/.test(labels[n - 1])) continue;
    const { runs } = await readPage(await doc.getPage(n));
    const text = (big) => runs.filter((r) => r.font.startsWith('AgencyFB') && (big ? r.size > 30 : r.size <= 30)).sort((a, b) => b.y - a.y || a.x - b.x).map((r) => r.str.trim()).join(' ').replace(/\s+/g, ' ');
    const title = text(true);
    if (!title) continue;
    const [, chapter, section, subtitle] = text(false).match(/^Chapter (\d+)(?:, Section (I+))?\s*(.*)$/) ?? [];
    if (chapter) openings.push({ page: n, chapter: Number(chapter), section, title, subtitle });
    else if (title === 'Glossary') openings.push({ page: n });
  }
  return partsFrom(openings, labels);
}
