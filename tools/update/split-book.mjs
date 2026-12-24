// Finds the chapters of a handbook the FAA publishes as one PDF. Each chapter
// opens with a title page set in Agency FB: "Chapter 6, Section I", then the
// title in large type and sometimes a subtitle. The page labels ("6-12", "G-4")
// say where the glossary is and where the last chapter ends. A book without
// labels is split by what is printed at the foot of its pages. A page with text
// that ends up in no part is reported, so nothing is left off the site unseen.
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

/**
 * The parts of a book whose every page says at its foot "Chapter 16, Mountain Weather 16-4". Exported for the tests.
 * `pages`: for each page its running text, and whether it opens with a title.
 * @returns {{ parts: object[], problems: string[] }}
 */
export function partsFromFooters(footers, pages = []) {
  const parts = [];
  const problems = [];
  let loose = []; // pages with text and no chapter, since the last page that had one
  const report = () => {
    // What comes before the first chapter is the preface and the contents.
    if (parts.length) problems.push(...loose.map((n) => `page ${n} of the PDF is in no chapter and is not on the site: “${pages[n - 1].text.trim().slice(0, 60)}…”`));
    loose = [];
  };
  for (const [i, footer] of footers.entries()) {
    const [, word, at, title] = footer.match(/^(Chapter|Appendix) (\d+|[A-Z]), (.+?) (?:\d+|[A-Z])-\d+$/) ?? [];
    if (!word) {
      if (pages[i]?.text.trim() && !FORM.test(pages[i].text)) loose.push(i + 1);
      continue;
    }
    const part = word === 'Chapter' ? { kind: 'chapter', chapter: Number(at) } : { kind: 'appendix', appendix: at };
    const same = (p) => p.kind === part.kind && p.chapter === part.chapter && p.appendix === part.appendix;
    if (parts.length && same(parts.at(-1))) {
      parts.at(-1).pages[1] = i + 1;
      loose = [];
    } else if (parts.some(same)) {
      problems.push(`page ${i + 1} of the PDF says “${footer}”, but ${word.toLowerCase()} ${at} ended before it.`);
    } else {
      // The title page of "Part 3" may introduce the chapters after it: it goes with the first of them.
      const introduced = loose.at(-1) === i && pages[i - 1].title;
      if (introduced) loose.pop();
      report();
      parts.push({ ...part, title, pages: [introduced ? i : i + 1, i + 1] });
    }
  }
  report();
  return { parts, problems };
}

/** The numbered pages of a book with page labels that no part holds, the index ("I-4") aside. Exported for the tests. */
export function pagesOutside(parts, labels) {
  const out = labels.filter((label, i) => /^(\d+|[A-HJ-Z])-\d+$/.test(label) && !parts.some((p) => i + 1 >= p.pages[0] && i + 1 <= p.pages[1]));
  return out.length ? [`pages ${out.join(', ')} of the PDF are in no chapter and are not on the site.`] : [];
}

const FORM = /^\s*Aviation Weather Handbook Feedback Form/; // the last page, to be mailed

/** The running text of each page, and whether the page opens with a title. */
async function textOf(doc) {
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    const size = (t) => Math.hypot(t.transform[2], t.transform[3]);
    const above = items.filter((t) => t.str !== undefined && t.transform[5] >= 50);
    pages.push({ title: above.some((t) => t.str.trim() && size(t) >= 28), text: above.filter((t) => size(t) < 28).map((t) => t.str + (t.hasEOL ? ' ' : '')).join('').replace(/\s+/g, ' ') });
  }
  return pages;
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

/** @returns {Promise<{ parts: object[], problems: string[] }>} */
export async function splitBook(file) {
  const doc = await openPdf(file);
  let labels = await doc.getPageLabels();
  if (!labels) {
    const footers = await footersOf(doc);
    if (partsFromFooters(footers).parts.length) return partsFromFooters(footers, await textOf(doc));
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
  const parts = partsFrom(openings, labels);
  return { parts, problems: pagesOutside(parts, labels) };
}
