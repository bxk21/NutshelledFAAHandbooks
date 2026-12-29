// Converts one FAA handbook PDF (a chapter or the glossary) to Markdown plus
// WebP figures, using the page layout pdfjs reports rather than its text order.
// Writes straight into the site (src/content/handbooks/, public/figures/), so
// `git diff` is the review of a reconversion; the checklist of things a diff
// cannot show goes to tools/convert/out/<handbook>/<slug>.review.md
// (see docs/conversion.md).
//
// Usage: npm run convert -- <handbook> <slug>
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import sharp from 'sharp';
import { rightColumn } from './columns.mjs';
import { aloneUnderHeading } from './figures.mjs';
import { joinHyphens, joinWords } from './hyphens.mjs';
import { LEADER, LIST_MARKER, listRow } from './lists.mjs';
import { closeUp, escapeMd } from './markdown.mjs';
import { gapsInLine, openPdf, readPage } from './pdf-layout.mjs';
import { normalize } from '../../src/lib/nutshell-match.mjs';
import { LABEL, isWordList } from '../../src/lib/parts.mjs';
import { PROFILES } from './profiles.mjs';
import { endsEarly, fullGrid, joinGrids, tableMarkdown } from './tables.mjs';
import { readWordPage, sameReport } from './word-page.mjs';

const CREDIT_RE = /©|copyright|courtesy|photo(graph)? by|image by|source:/i;
const RENDER_SCALE = 3; // 216 dpi: enough to pinch-zoom figure labels on a phone
const root = new URL('../..', import.meta.url).pathname;

const [handbookId, slug] = process.argv.slice(2);
const handbooks = JSON.parse(await readFile(join(root, 'sources/handbooks.json'), 'utf8'));
const handbook = handbooks[handbookId];
const part = handbook?.parts.find((p) => p.slug === slug);
if (!part) {
  console.error(`unknown part ${handbookId}/${slug}`);
  process.exit(2);
}
const profile = PROFILES[handbook.profile];
const isAppendix = part.kind === 'appendix';
const pdfPath = join(root, 'sources/pdf', basename(new URL(part.pdf).pathname));
const reviewDir = join(root, 'tools/convert/out', handbookId);
const contentDir = join(root, 'src/content/handbooks', handbookId);
const figDir = join(root, 'public/figures', handbookId, slug);
await mkdir(reviewDir, { recursive: true });
await mkdir(contentDir, { recursive: true });
// A figure dropped by a converter change must not survive from the last run.
await rm(figDir, { recursive: true, force: true });
await mkdir(figDir, { recursive: true });

const doc = await openPdf(pdfPath);

const review = { captions: [], figures: [], leftovers: [], hyphenJoins: [], urlJoins: [], pageLabels: [], fixes: [], unreferenced: [], renamed: [], misnumbered: [], tableRows: [], lostNotes: [], symbols: [], letters: 0, addedLetters: 0 };
review.fixes = await loadFixes();
let vocabulary = new Set(); // every word of the running text
let columnWidth = 0;
const lineWidths = [];

async function main() {
const items = []; // flow items in reading order: lines and figures
const [firstPage, lastPage] = part.pages ?? [1, doc.numPages]; // a chapter of a one-PDF handbook
for (let n = firstPage; n <= lastPage; n++) {
  const page = await doc.getPage(n);
  const { width, height, ...drawn } = await readPage(page, profile);
  const { runs, boxes: allBoxes, tables = [], notes = [] } = profile.word ? readWordPage(drawn) : drawn;
  // The shadow behind an appendix's title reaches over the text and pictures below.
  const boxes = isAppendix ? allBoxes.filter((b) => !runs.some((r) => r.font.startsWith('AgencyFB') && insideBox(r, b))) : allBoxes;
  for (const r of runs) {
    r.role ??= profile.classify(r);
    if (r.role.text) r.str = r.role.text;
    if (isAppendix && isPageTitle(r)) r.role = { type: 'heading', level: 2 };
    // Numbers in heading type are the figures on an instrument's dial.
    if (r.role.type === 'heading' && /^[\d\s]+$/.test(r.str)) r.role = { type: 'figure' };
  }
  // The subscript of a V speed in a heading is too small to count as heading type.
  for (const r of runs.filter((r) => r.role.type === 'figure' && r.size < 8)) {
    const h = runs.find((o) => o.role.type === 'heading' && !o.role.style && o.font === r.font && o.y - r.y > 0 && o.y - r.y < 3 && Math.abs(r.x - o.x - o.w) < 2);
    if (h) r.role = { type: 'heading', level: h.role.level, style: 'sub' };
  }
  const label = runs.filter((r) => r.role.type === 'pageLabel').sort((a, b) => a.x - b.x).map((r) => r.str.trim()).join('');
  if (label) review.pageLabels.push(label);

  const split = columnSplit(runs, width, n);
  let figures = findFigures({ runs, boxes, width, height, page: n });
  const inFigure = (r) => figures.some((f) => insideBox(r, f.box));
  const prose = (r) => ['heading', 'body'].includes(r.role.type) && !inFigure(r) && !r.caption;
  const symbols = [];
  if (isAppendix) await leaderSymbols(symbols, page, n, runs.filter(prose), boxes, height, split);
  for (const col of [0, 1]) await inlineSymbols(symbols, page, n, runs.filter((r) => prose(r) && !r.inSymbol && columnOf(r, split) === col), runs, boxes, height);
  // A drawing already shown in its sentence is not shown again below it.
  figures = figures.filter((f) => f.number || !symbols.some((s) => overlaps(s.box, f.box, -1)));
  for (const fig of figures) {
    fig.file = `${fig.id}.webp`;
    const size = await renderFigure(page, fig, height, join(figDir, fig.file));
    Object.assign(fig, size);
    review.figures.push(fig);
  }

  const flow = [...runs.filter((r) => prose(r) && !r.inSymbol), ...symbols];
  for (const r of runs) {
    if ((r.role.type === 'figure' || (r.role.type === 'captionText' && !r.caption)) && !r.role.hidden && !r.inSymbol && !inFigure(r)) review.leftovers.push({ page: n, x: r.x, y: r.y, text: r.str, font: r.font, size: r.size });
  }

  review.letters += letters(flow.filter((r) => !r.html).map((r) => r.str).join(''));

  for (const col of [0, 1]) {
    const colRuns = flow.filter((r) => columnOf(r, split) === col);
    // A line of nothing but degree signs slipped out of a drawing's labels.
    const lines = groupLines(colRuns).filter((l) => {
      if (!l.runs.every((r) => r.str.trim() === '°')) return true;
      for (const r of l.runs) review.leftovers.push({ page: n, x: r.x, y: r.y, text: r.str, font: r.font, size: 0 });
      return false;
    });
    const colX = profile.margin ?? Math.min(...lines.map((l) => l.x0));
    for (const l of lines) {
      if (l.tabular) review.tableRows.push(rowText(l));
      l.page = n;
      l.col = col;
      l.colX = colX;
      lineWidths.push(Math.round(l.x1 - colX));
    }
    const colFigures = figures.filter((f) => columnOf({ x: (f.box.x0 + f.box.x1) / 2 }, split) === col);
    const merged = [...lines.map((l) => ({ kind: 'line', y: l.y, line: l })), ...colFigures.map((f) => ({ kind: 'figure', y: f.box.y1, figure: f }))];
    merged.sort((a, b) => b.y - a.y);
    items.push(...merged);
  }
  for (const t of tables) {
    const table = await readTable(page, t, drawn.boxes, height, n);
    // In reading order: before the first thing on this page that is lower.
    const at = items.findIndex((i) => (i.line?.page ?? i.figure?.page ?? i.page) === n && i.y < t.y1);
    items.splice(at < 0 ? items.length : at, 0, { kind: 'table', page: n, y: t.y1, table });
  }
  for (const note of notes) {
    review.letters += letters(note.runs.map((r) => r.str).join(''));
    items.push({ kind: 'note', page: n, y: 0, number: note.number, lines: groupLines(note.runs) });
  }
}

// Justified body lines all share one width; the most common width is the column's.
const counts = new Map();
for (const w of lineWidths) counts.set(w, (counts.get(w) ?? 0) + 1);
columnWidth = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;

const blocks = buildBlocks(items);
vocabulary = new Set(blocks.filter((b) => b.segments).flatMap((b) => blockText(b).toLowerCase().match(/[a-z]+/g) ?? []));
const placed = placeFigures(blocks);
const converted = closeUp(joinHyphens(part.kind === 'glossary' ? glossaryMarkdown(placed) : chapterMarkdown(placed)));
// Every letter of the running text must reach the page, whatever became of its
// layout, except the "a." of a lettered list, which the page numbers itself.
const markers = blocks.filter((b) => b.type === 'item' && /^[a-z]/.test(b.marker)).length;
const lettersLost = Math.max(0, review.letters + review.addedLetters - markers - letters(converted.replace(/<figure[\s\S]*?<\/figure>/g, '')));
const body = applyFixes(converted);
const frontmatter = [
  '---',
  `title: ${JSON.stringify(part.title)}`,
  `handbook: ${handbookId}`,
  part.chapter ? `chapter: ${part.chapter}` : null,
  part.appendix ? `appendix: ${part.appendix}` : null,
  `kind: ${part.kind}`,
  `edition: ${handbook.edition}`,
  `source: ${part.pdf}`,
  review.pageLabels.length ? `pages: ${JSON.stringify(`${review.pageLabels[0]} to ${review.pageLabels.at(-1)}`)}` : null,
  '---',
  '',
].filter((l) => l !== null).join('\n');
await writeFile(join(contentDir, `${slug}.md`), `${frontmatter}\n${body}\n`);
const measured = measure(body, lettersLost);
await writeFile(join(reviewDir, `${slug}.review.md`), reviewMarkdown());
await writeFile(join(reviewDir, `${slug}.measures.json`), `${JSON.stringify(measured, null, 2)}\n`);
console.log(`wrote ${join(contentDir, `${slug}.md`)}: ${blocks.filter((b) => b.type === 'heading').length} headings, ${review.figures.length} figures, ${review.leftovers.length} leftover runs`);
console.log(`review: git diff, then ${join(reviewDir, `${slug}.review.md`)}`);
}

// ---------------------------------------------------------------------------

// Hand fixes live in sources/fixes/<handbook>/<slug>.json, not in the
// committed Markdown, so a reconversion (a new edition, a converter fix)
// keeps them. Each fix must match exactly once, so a stale one fails loudly.
async function loadFixes() {
  try {
    return JSON.parse(await readFile(join(root, 'sources/fixes', handbookId, `${slug}.json`), 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
}

function applyFixes(markdown) {
  let out = markdown;
  for (const fix of review.fixes) {
    const count = out.split(fix.find).length - 1;
    if (count !== 1) throw new Error(`fix "${fix.why}" matches ${count} times, not once: ${JSON.stringify(fix.find)}`);
    out = out.replace(fix.find, () => fix.replace);
  }
  return out;
}

// A run belongs to the column its left edge starts in. The gutter is not the
// page midline: binding margins shift both columns (PHAK: 36/285 on even pages,
// 72/321 on odd), so it is found from where body lines start.
function columnOf(r, split) {
  return r.x < split ? 0 : 1;
}

const splitByParity = {};
function columnSplit(runs, pageWidth, pageNumber) {
  if (profile.margin) return Infinity; // one column
  const parity = pageNumber % 2;
  const right = rightColumn(runs, pageWidth);
  // Minus slack for runs that start a hair early.
  if (right !== undefined) splitByParity[parity] = right - 6;
  return splitByParity[parity] ?? pageWidth / 2;
}

function insideBox(r, b) {
  const cx = r.x + Math.min(r.w, 20) / 2;
  const cy = r.y + r.size / 3;
  return cx >= b.x0 && cx <= b.x1 && cy >= b.y0 && cy <= b.y1;
}

const overlaps = (a, b, pad = 0) => a.x0 <= b.x1 + pad && a.x1 >= b.x0 - pad && a.y0 <= b.y1 + pad && a.y1 >= b.y0 - pad;
const union = (a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
const insideOf = (a, b) => a.x0 >= b.x0 && a.x1 <= b.x1 && a.y0 >= b.y0 && a.y1 <= b.y1;
/** How far apart two boxes are horizontally; 0 when one is above the other. */
const aside = (a, b) => Math.max(0, a.x0 - b.x1, b.x0 - a.x1);
const isItalicBody = (r) => r.role.type === 'body' && r.role.style === 'em';
const runBox = (r) => (r.up ? { x0: r.x - r.size * 0.8, y0: r.y, x1: r.x + r.size * 0.25, y1: r.y + r.w } : { x0: r.x, y0: r.y - r.size * 0.25, x1: r.x + r.w, y1: r.y + r.size * 0.8 });

// A figure is a caption ("Figure 4-3." + italic text) plus the drawn graphics
// directly above it. Graphics with no caption below (page backgrounds, rules)
// are not figures.
function findFigures({ runs, boxes, width, height, page }) {
  const pageArea = width * height;
  const clusters = [];
  for (const b of boxes) {
    // A page background has the text on it; a figure that fills the page does not.
    const share = ((b.x1 - b.x0) * (b.y1 - b.y0)) / pageArea;
    if (share > 0.9 || (share > 0.6 && runs.some((r) => ['body', 'heading'].includes(r.role.type) && r.str.trim().length > 3 && insideBox(r, b)))) continue;
    if (b.x1 - b.x0 < 0.5 && b.y1 - b.y0 < 0.5) continue;
    const box = { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 };
    const hits = clusters.filter((c) => overlaps(c.box, box, 6));
    const merged = hits.reduce((acc, c) => ({ box: union(acc.box, c.box), raster: acc.raster || c.raster }), { box, raster: b.kind === 'image' });
    for (const h of hits) clusters.splice(clusters.indexOf(h), 1);
    clusters.push(merged);
  }

  const sideways = runs.find((r) => r.role.type === 'captionLabel' && r.up);
  if (sideways) return [sidewaysFigure(sideways, runs, clusters, page)];

  const captions = [];
  for (const label of runs.filter((r) => r.role.type === 'captionLabel')) {
    const number = figureNumber(label);
    const parts = [label];
    label.caption = true;
    let lineY = label.y;
    // A caption beside this one starts at its own label; stop before it.
    const right = Math.min(width, ...runs.filter((r) => r.role.type === 'captionLabel' && r.x > label.x + 5 && Math.abs(r.y - label.y) < 30).map((r) => r.x - 2));
    // A few captions are set as large as body italics (Figure 2-23).
    const large = runs.some((r) => isItalicBody(r) && Math.abs(r.y - label.y) < 2 && r.x > label.x && r.x - (label.x + label.w) < 8);
    // Words set in another font (“hold short” in bold), and the letters that
    // point into the figure ("A illustrates …"), which are set like its labels.
    const isInset = (r) => (r.role.type === 'figure' ? /^[A-Z]$/.test(r.str.trim()) : r.role.type === 'body' && r.role.style && r.str.trim()) && runs.some((o) => o.role.type === 'captionText' && Math.abs(o.y - r.y) < 2.5 && Math.min(Math.abs(o.x + o.w - r.x), Math.abs(r.x + r.w - o.x)) < 8);
    const isText = (r) => r.role.type === 'captionText' || (large && isItalicBody(r)) || isInset(r);
    for (;;) {
      const next = runs.filter((r) => isText(r) && !r.caption && r.x < right
        && ((Math.abs(r.y - lineY) < 2 && r.x > label.x) || (lineY - r.y > 5 && lineY - r.y < 14 && Math.abs(r.x - label.x) < (r.role.type === 'figure' ? 3 : 14))));
      if (!next.length && profile.margin) {
        // Centred captions: the next line starts anywhere, but is all italic.
        const below = runs.filter((r) => lineY - r.y > 5 && lineY - r.y < 14 && r.str.trim());
        if (below.length && below.every((r) => isText(r) && !r.caption)) next.push(...below);
      }
      if (!next.length) break;
      for (const r of next) { r.caption = true; parts.push(r); }
      lineY = Math.min(...next.map((r) => r.y));
    }
    // A degree sign or full stop in the caption may be set in the body font.
    for (const r of runs.filter((r) => r.role.type === 'body' && !r.caption && /^[^A-Za-z0-9\s]{1,2}$/.test(r.str.trim()))) {
      if (!parts.some((p) => Math.abs(p.y - r.y) < 2 && r.x >= p.x && r.x <= p.x + p.w + 4)) continue;
      r.caption = true;
      parts.push(r);
    }
    const text = parts.slice(1).sort((a, b) => (Math.abs(a.y - b.y) > 4 ? b.y - a.y : a.x - b.x))
      .map((r, i, all) => {
        const before = all[i - 1];
        const touching = before && Math.abs(before.y - r.y) <= 4 && r.x - before.x - before.w < 0.8;
        return (touching && ![r, before].some((o) => o.role.type === 'figure') ? '' : ' ') + r.str;
      }).join('').trim().replace(/\s+/g, ' ').replace(/ ([°.,])/g, '$1').replace(/^\. /, '');
    review.captions.push(number);
    const legend = label.legend ? `${/[.!?)]$/.test(text) ? '' : '.'} ${label.legend}` : '';
    const marks = runs.filter((r) => r.role.type === 'noteMark' && r.role.of === label.str).map((r) => r.str.trim());
    captions.push({ number, label, marks, text: text + legend, top: label.legendTop ?? label.y + label.size, box: parts.map(runBox).reduce(union) });
  }

  const figures = [];
  const spare = [];
  for (const c of clusters) {
    // The caption sits under the graphics, or over their bottom edge when a
    // photo bleeds behind it (Figure 4-8).
    const below = captions
      .filter((cap) => cap.top <= c.box.y0 + 25 && cap.top < (c.box.y0 + c.box.y1) / 2 && c.box.y0 - cap.top < 60
        && cap.box.x0 < c.box.x1 && cap.box.x1 + 150 > c.box.x0)
      // Side by side figures: the caption under this one beats a nearer one beside it.
      .sort((a, b) => aside(a.box, c.box) - aside(b.box, c.box) || Math.abs(c.box.y0 - a.top) - Math.abs(c.box.y0 - b.top));
    if (!below.length) { spare.push(c); continue; }
    const cap = below[0];
    let fig = figures.find((f) => f.caption === cap);
    if (!fig) figures.push(fig = { id: `figure-${cap.number}`, number: cap.number, caption: cap, page, box: c.box, raster: false });
    fig.box = union(fig.box, c.box);
    fig.raster ||= c.raster;
  }

  // Artwork in two pieces, one above the other over a single caption (Figure 5-62).
  for (const fig of figures) {
    for (const c of [...spare].sort((a, b) => a.box.y0 - b.box.y0)) {
      const gap = c.box.y0 - fig.box.y1;
      if (gap < -2 || gap > 15 || Math.abs(c.box.x0 - fig.box.x0) > 10 || Math.abs(c.box.x1 - fig.box.x1) > 10) continue;
      if (runs.some((r) => ['body', 'heading', 'captionLabel'].includes(r.role.type) && r.str.trim() && r.y > fig.box.y1 && r.y < c.box.y0 && r.x < fig.box.x1 && r.x + r.w > fig.box.x0)) continue;
      fig.box = union(fig.box, c.box);
      fig.raster ||= c.raster;
      spare.splice(spare.indexOf(c), 1);
    }
  }

  // Artwork in separate pieces with nothing but their own labels between them.
  const printed = runs.filter((r) => ['body', 'heading', 'captionLabel', 'captionText'].includes(r.role.type) && r.str.trim());
  for (let joined = true; joined;) {
    joined = false;
    for (const c of spare) {
      if (c.box.x1 - c.box.x0 < 20 || c.box.y1 - c.box.y0 < 20) continue;
      const apart = (f) => Math.max(aside(c.box, f.box), c.box.y0 - f.box.y1, f.box.y0 - c.box.y1);
      const fig = figures.filter((f) => apart(f) < 60 && c.box.y1 > f.caption.top).sort((a, b) => apart(a) - apart(b))[0];
      if (!fig) continue;
      const grown = union(fig.box, c.box);
      if (printed.some((r) => overlaps(runBox(r), grown, -1) && !insideBox(r, c.box) && !insideBox(r, fig.box))) continue;
      if (printed.some((r) => r.role.type === 'body' && r.str.trim().length > 20 && insideBox(r, c.box))) continue;
      if (figures.some((f) => f !== fig && overlaps(f.box, grown))) continue;
      fig.box = grown;
      fig.raster ||= c.raster;
      spare.splice(spare.indexOf(c), 1);
      joined = true;
      break;
    }
  }

  for (const fig of figures) {
    // Labels drawn as text belong to the figure even when they sit just outside its strokes.
    const labels = runs.filter((r) => (r.role.type === 'figure' || r.role.symbol) && overlaps(runBox(r), fig.box, r.role.symbol ? 0 : 10));
    for (const r of labels) fig.box = union(fig.box, runBox(r));
    // Titles and callouts can float further out ("Coefficient of Lift Curve"
    // above Figure 5-41). Take them in unless that would swallow anything else.
    for (const r of runs.filter((r) => r.role.type === 'figure' && !r.role.hidden && !labels.includes(r))) {
      if (!overlaps(runBox(r), fig.box, 40)) continue;
      const grown = union(fig.box, runBox(r));
      if (runBox(r).y0 < fig.caption.top) continue;
      if (runs.some((o) => ['body', 'heading', 'captionLabel', 'captionText'].includes(o.role.type) && !insideBox(o, fig.box) && overlaps(runBox(o), grown))) continue;
      if (clusters.some((c) => !insideOf(c.box, fig.box) && overlaps(c.box, grown) && !overlaps(c.box, fig.box))) continue;
      fig.box = grown;
      labels.push(r);
    }
    fig.labels = labels.map((r) => r.str.trim());
    // A photo's bounding box can run behind the neighbouring column (Figure
    // 4-8); trim the crop back to the edge of any body line it overlaps.
    const center = (fig.box.x0 + fig.box.x1) / 2;
    const whole = { ...fig.box };
    for (const r of runs.filter((r) => r.role.type === 'body' && !r.caption && r.size >= 9 && r.str.trim() && overlaps(runBox(r), fig.box))) {
      if (r.x + r.w / 2 < center) fig.box.x0 = Math.max(fig.box.x0, r.x + r.w + 4);
      else fig.box.x1 = Math.min(fig.box.x1, r.x - 4);
      fig.trimmed = true;
    }
    // Losing more than half its width: that text is printed on the artwork, not beside it (a form).
    if (fig.box.x1 - fig.box.x0 < (whole.x1 - whole.x0) / 2) Object.assign(fig, { box: whole, trimmed: false });
    // An image's hidden margin can reach into the figure beside it, or up over
    // the caption of the figure above; keep to this figure's own column and rows.
    for (const cap of captions) {
      if (cap === fig.caption) continue;
      const other = figures.find((f) => f.number === cap.number);
      const shared = other ? Math.min(other.box.y1, fig.box.y1) - Math.max(other.box.y0, fig.box.y0) : 0;
      const beside = other && overlaps(other.box, fig.box) && shared > Math.min(other.box.y1 - other.box.y0, fig.box.y1 - fig.box.y0) / 2;
      if (!beside && !overlaps(cap.box, fig.box)) continue;
      if (!beside) {
        if (cap.box.y0 <= (fig.box.y0 + fig.box.y1) / 2) continue;
        fig.box.y1 = Math.min(fig.box.y1, cap.box.y0 - 4);
      } else if (cap.label.x > fig.caption.box.x1) fig.box.x1 = Math.min(fig.box.x1, cap.label.x - 4);
      else if (cap.box.x1 < fig.caption.label.x) fig.box.x0 = Math.max(fig.box.x0, fig.caption.label.x - 3);
      else continue;
      fig.trimmed = true;
    }
    fig.box = { x0: Math.max(0, fig.box.x0 - 3), y0: Math.max(fig.caption.top + 1, fig.box.y0 - 3), x1: Math.min(width, fig.box.x1 + 3), y1: Math.min(height, fig.box.y1 + 3) };
    fig.captionText = fig.caption.text;
    fig.notes = fig.caption.marks;
    fig.creditFlag = [fig.captionText, ...fig.labels].some((t) => CREDIT_RE.test(t));
    // Everything printed inside, whatever font it is set in, so search finds it.
    fig.text = readingOrder(runs.filter((r) => !r.caption && insideBox(r, fig.box)));
    delete fig.caption;
  }

  // A drawn box with text but no caption (the worked examples in chapter 10)
  // is content too. It becomes an image whose alt text is what it says.
  for (const c of spare.sort((a, b) => b.box.y1 - a.box.y1)) {
    if (figures.some((f) => overlaps(f.box, c.box))) continue;
    const inside = runs.filter((r) => !r.caption && insideBox(r, c.box));
    const own = inside.filter((r) => r.role.type === 'figure');
    if ((own.map((r) => r.str).join('').length < 40 || own.length < inside.length / 2) && !setInText(c.box, runs) && !(isAppendix && c.raster && c.box.x1 - c.box.x0 > 150 && c.box.y1 - c.box.y0 > 150)) continue;
    let box = c.box;
    for (const r of own) box = union(box, runBox(r));
    const n = figures.filter((f) => !f.number).length + 1;
    const text = readingOrder(inside);
    figures.push({
      id: `box-${page}-${n}`, number: null, page, raster: c.raster, labels: own.map((r) => r.str.trim()), text, captionText: '',
      creditFlag: CREDIT_RE.test(text),
      box: { x0: Math.max(0, box.x0 - 3), y0: Math.max(0, box.y0 - 3), x1: Math.min(width, box.x1 + 3), y1: Math.min(height, box.y1 + 3) },
    });
  }
  return figures;
}

/** The number on a caption's label. The FAA misprints its chapter now and then ("Figure 6-48" in chapter 7). */
function figureNumber(label) {
  const number = label.str.match(new RegExp(`(${LABEL}[A-Z]?)`))[1];
  if (!part.chapter || Number(number.split('-')[0]) === part.chapter) return number;
  const meant = `${part.chapter}-${number.split('-')[1]}`;
  review.misnumbered.push({ number, meant });
  return meant;
}

/** A page turned on its side, all one figure, with the caption reading up its right edge. */
function sidewaysFigure(label, runs, clusters, page) {
  const number = figureNumber(label);
  const caption = [label];
  for (let x = label.x; ;) {
    const next = runs.filter((r) => r.up && r.role.type === 'captionText' && !caption.includes(r) && ((Math.abs(r.x - x) < 2 && r.y > label.y) || (r.x - x > 5 && r.x - x < 14)));
    if (!next.length) break;
    caption.push(...next);
    x = Math.max(...next.map((r) => r.x));
  }
  for (const r of caption) r.caption = true;
  const captionText = caption.slice(1).sort((a, b) => (Math.abs(a.x - b.x) > 4 ? a.x - b.x : a.y - b.y)).map((r) => r.str.trim()).join(' ').replace(/\s+/g, ' ');
  review.captions.push(number);
  const inside = runs.filter((r) => !r.caption && r.role.type !== 'pageLabel' && r.x < label.x - label.size);
  const box = [...clusters.map((c) => c.box).filter((b) => b.x0 < label.x - label.size), ...inside.map(runBox)].reduce(union);
  return {
    id: `figure-${number}`, number, page, raster: clusters.some((c) => c.raster), turn: 90, captionText,
    labels: inside.map((r) => r.str.trim()),
    text: [...inside].sort((a, b) => a.x - b.x || a.y - b.y).map((r) => r.str.trim()).join(' '),
    creditFlag: [captionText, ...inside.map((r) => r.str)].some((t) => CREDIT_RE.test(t)),
    box: { x0: Math.max(0, box.x0 - 3), y0: Math.max(0, box.y0 - 3), x1: Math.min(label.x - label.size, box.x1 + 3), y1: box.y1 + 3 },
  };
}

/** A title printed over one page of an appendix: "Cruise Performance for a Cessna Model 172R". */
function isPageTitle(r) {
  return r.font.startsWith('AgencyFB') && r.size < 30 && !/^Appendix [A-Z]$/.test(r.str.trim()) && normalize(r.str) !== normalize(part.title);
}

/** "At or Above ........ ↑": what is drawn at the end of a dotted line becomes a picture, with any letters in it. */
async function leaderSymbols(symbols, page, n, text, boxes, height, split) {
  const lines = [0, 1].flatMap((col) => groupLines(text.filter((r) => columnOf(r, split) === col)).map((l) => {
    const dots = l.runs.findIndex((r) => /(\.\s?){5,}/.test(r.str));
    if (dots < 0) return null;
    const run = l.runs[dots];
    const tail = run.str.match(/(?:\.\s?){5,}(.*)$/)[1].trim(); // "T" in "...... T→( )"
    const phrase = [...l.runs.slice(0, dots).map((r) => r.str), run.str.slice(0, run.str.search(/(\.\s?){5,}/))].join('').replace(/\s+/g, ' ').trim();
    return { y: l.y, run, tail, phrase, runs: l.runs.slice(dots + 1), end: run.x + run.w - tail.length * run.size * 0.65 };
  })).filter(Boolean);
  // Each drawing belongs to the line its middle is nearest to.
  const drawings = [];
  for (const b of boxes.filter((b) => b.x1 - b.x0 < 60 && b.y1 - b.y0 < 30)) {
    const touching = drawings.filter((d) => overlaps(d, b, 0.4));
    for (const d of touching) drawings.splice(drawings.indexOf(d), 1);
    drawings.push([b, ...touching].reduce(union));
  }
  const drawnAt = Map.groupBy(drawings, (b) => {
    const off = (l) => Math.abs((b.y0 + b.y1) / 2 - l.y - 4);
    const near = lines.filter((l) => b.x0 > l.end - 3 && b.x1 < l.end + 60 && off(l) < 12);
    return near.sort((p, q) => off(p) - off(q))[0];
  });
  for (const l of lines) {
    const drawn = drawnAt.get(l);
    if (!drawn) continue;
    for (const r of l.runs) r.inSymbol = true;
    if (l.tail) l.run.str = l.run.str.slice(0, l.run.str.lastIndexOf(l.tail));
    const box = [...drawn, ...(l.tail ? [{ x0: l.end, y0: l.y - 1, x1: l.run.x + l.run.w, y1: l.y + l.run.size * 0.72 }] : []), ...l.runs.filter((r) => r.str.trim()).map((r) => ({ x0: r.x, y0: r.y - 1, x1: r.x + r.w, y1: r.y + r.size * 0.72 }))].reduce(union);
    const file = `symbol-${n}-${symbols.length + 1}.webp`;
    const fig = { box: { x0: Math.max(l.end + 0.5, box.x0 - 1), y0: box.y0 - 1, x1: box.x1 + 1, y1: box.y1 + 1 } };
    const size = await renderFigure(page, fig, height, join(figDir, file));
    // What it means tells the arrows apart for someone who cannot see them; the letters in it follow.
    const alt = [`symbol for ${l.phrase}`, [l.tail, ...l.runs.map((r) => r.str.trim())].join(' ').trim()].filter(Boolean).join(': ');
    symbols.push({ box: fig.box, x: l.end, y: l.y, w: fig.box.x1 - l.end, size: 10, font: '', str: '', role: { type: 'body', style: 'html' }, html: `<img class="symbol" src="/figures/${handbookId}/${slug}/${file}" alt="${escapeHtml(alt)}" width="${size.width}" height="${size.height}">` });
    review.symbols.push(`p${n}: ${file}, at the end of a dotted line`);
  }
}

/** Small drawings set inside a sentence: "a triangle containing a “T” (▼) appears". Each becomes a picture in the line. */
async function inlineSymbols(symbols, page, n, text, runs, boxes, height) {
  const lines = groupLines(text);
  for (const l of lines) {
    if (l.role.type !== 'body') continue;
    for (const { r, next, i } of gapsInLine(l, lines)) {
      // Justified text never opens a gap this wide, and an opening bracket never one at all.
      const width = next.x - (r.x + r.w);
      if (width < (/\($/.test(r.str.trim()) ? 4 : 10) || width > 120 || LIST_MARKER.test(r.str.trim())) continue;
      const gap = { x0: r.x + r.w - 2, x1: next.x + 2, y0: l.y - 7, y1: l.y + 13 };
      const drawn = boxes.filter((b) => insideOf(b, gap));
      if (!drawn.length || symbols.some((s) => overlaps(s.box, drawn.reduce(union)))) continue;
      // Beside the line, it may be a slice of a taller picture the text runs around.
      const all = drawn.reduce(union);
      if ((!r.str || !next.str) && boxes.some((b) => b.x1 - b.x0 < 200 && !insideOf(b, gap) && overlaps(b, all, 8))) continue;
      const labels = runs.filter((o) => o.role.type === 'figure' && insideBox(o, gap));
      for (const o of labels) o.inSymbol = true;
      const box = [...drawn, ...labels.map(runBox)].reduce(union, { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
      if (box.y1 - box.y0 < 3 && !/\($/.test(r.str.trim())) continue; // the bar of a fraction
      const file = `symbol-${n}-${symbols.length + 1}.webp`;
      const fig = { box: { x0: Math.max(gap.x0 + 2, box.x0 - 1), y0: box.y0 - 1, x1: Math.min(gap.x1 - 2, box.x1 + 1), y1: box.y1 + 1 } };
      const size = await renderFigure(page, fig, height, join(figDir, file));
      const alt = labels.map((o) => o.str.trim()).join(' ') || 'chart symbol';
      // The gap is the only space there is between the picture and a word beside it.
      const [before, after] = [/[\p{L}\p{N}]$/u.test(r.str) ? ' ' : '', /^[\p{L}\p{N}]/u.test(next.str) ? ' ' : ''];
      symbols.push({ box: fig.box, x: r.x + r.w, y: l.y, w: next.x - (r.x + r.w), size: 10, font: '', str: '', role: { type: 'body', style: 'html' }, html: `${before}<img class="symbol" src="/figures/${handbookId}/${slug}/${file}" alt="${escapeHtml(alt)}" width="${size.width}" height="${size.height}">${after}` });
      review.symbols.push(`p${n}: ${file}, after "${l.runs.slice(0, i + 1).map((o) => o.str).join('').slice(-50)}"`);
    }
  }
}

/** A small picture the text of a column runs around: a chart symbol shown where it is explained. */
function setInText(box, runs) {
  const [w, h] = [box.x1 - box.x0, box.y1 - box.y0];
  if (w < 25 || w > 120 || h < 8 || h > 120) return false;
  const text = runs.filter((r) => r.role.type === 'body' && r.size >= 9 && r.str.trim());
  if (text.some((r) => overlaps(runBox(r), { ...box, y0: box.y0 + 3, y1: box.y1 - 3 }))) return false;
  const beside = text.filter((r) => r.y > box.y0 - 10 && r.y < box.y1 + 8 && r.x + r.w < box.x0 + 1 && box.x0 - (r.x + r.w) < 12);
  return new Set(beside.map((r) => Math.round(r.y))).size >= 1;
}

/** How many letters a text has, not counting HTML tags. */
function letters(text) {
  return (text.replace(/(?<!\\)<\/?[a-z][^>]*>/g, '').match(/[A-Za-z]/g) ?? []).length;
}

/** Text of a drawing, top to bottom and left to right. */
function readingOrder(runs) {
  const rows = [];
  for (const r of [...runs].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const row = rows.find((w) => Math.abs(w.y - r.y) < 2);
    if (row) row.runs.push(r);
    else rows.push({ y: r.y, runs: [r] });
  }
  return rows.map((w) => w.runs.sort((a, b) => a.x - b.x).map((r) => r.str.trim()).join(' ')).join(' ')
    .replace(/(\s*\.){4,}\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

const rejoined = (text) => joinWords(text, vocabulary);

/** The distinct words in a drawing, for the search index; numbers are not worth indexing. */
function searchWords(text) {
  const seen = new Map();
  for (const [w] of text.matchAll(/[A-Za-z][A-Za-z'’/-]{2,}/g)) if (!seen.has(w.toLowerCase())) seen.set(w.toLowerCase(), w);
  return [...seen.values()].join(' ');
}

let rendered = {}; // the last page drawn: its figures and symbols are cut from one picture
async function renderPage(page) {
  if (rendered.page === page) return rendered;
  const viewport = page.getViewport({ scale: RENDER_SCALE });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  return (rendered = { page, canvas: { width: canvas.width, height: canvas.height }, png: canvas.toBuffer('image/png') });
}

async function renderFigure(page, fig, pageHeight, file) {
  const { canvas, png } = await renderPage(page);
  const left = Math.floor(fig.box.x0 * RENDER_SCALE);
  const top = Math.floor((pageHeight - fig.box.y1) * RENDER_SCALE);
  const w = Math.min(canvas.width - left, Math.ceil((fig.box.x1 - fig.box.x0) * RENDER_SCALE));
  const h = Math.min(canvas.height - top, Math.ceil((fig.box.y1 - fig.box.y0) * RENDER_SCALE));
  // Extract first, then trim plain margins (an image box larger than its artwork).
  const cropped = await sharp(png).extract({ left, top, width: w, height: h }).png().toBuffer();
  const upright = fig.turn ? await sharp(cropped).rotate(fig.turn).png().toBuffer() : cropped;
  const info = await sharp(upright).trim({ threshold: 8 }).webp({ quality: 80 }).toFile(file);
  // Display at 1.5 CSS px per PDF point: the printed size on a typical screen.
  const toCss = (px) => Math.round((px / RENDER_SCALE) * 1.5);
  return { width: toCss(info.width), height: toCss(info.height), bytes: info.size };
}

function groupLines(runs) {
  // In a book made in Word, raised and lowered figures go last, onto the lines the words have made.
  const isSmall = (r) => (r.role.type === 'body' ? r.size < 9 : r.role.style === 'sub');
  const sorted = [...runs].sort((a, b) => (profile.word ? isSmall(a) - isSmall(b) : 0) || b.y - a.y || a.x - b.x);
  const lines = [];
  for (const r of sorted) {
    const small = isSmall(r);
    const line = lines.find((l) => Math.abs(l.y - r.y) < (small ? 3 : 1.5));
    if (line) line.runs.push(r);
    else lines.push({ y: r.y, runs: [r] });
  }
  for (const l of lines) {
    l.runs.sort((a, b) => a.x - b.x);
    const main = l.runs.find((r) => r.size >= 9) ?? l.runs[0];
    l.y = main.y;
    l.x0 = l.runs[0].x;
    l.x1 = Math.max(...l.runs.map((r) => r.x + r.w));
    l.role = main.role;
    l.segments = [];
    let prevEnd = null;
    for (const r of l.runs) {
      // Justified text never opens a gap this wide; a table does.
      if (prevEnd !== null && r.x - prevEnd > 24 && r.str.trim() && !LIST_MARKER.test(l.runs[0].str.trim())) l.tabular = true;
      let style = r.role.style ?? '';
      const bold = style.startsWith('strong');
      if (r.size < 9 && r.role.type === 'body') style = r.y < l.y - 0.5 ? 'sub' : r.y > l.y + 0.5 ? 'sup' : style;
      const space = prevEnd !== null && r.x - prevEnd > 0.8 && !['sub', 'sup'].includes(style) ? ' ' : '';
      l.segments.push(r.html ? { text: r.html, style } : { text: space + r.str, style, bold });
      prevEnd = r.x + r.w;
    }
  }
  return lines.sort((a, b) => b.y - a.y);
}

const GARBLED_RE = /=\s*=|^\.\s\.|=\s*\d$|^(<su[bp]>|\d\s)[^.]{0,30}.*=|^(flight hours|NM|knots)\S* specific|(?<![\d>])⁄|[a-z] \d \d [a-z]|^(?:[A-Z][\w. ]{3,40} [–+-]?[\d,.]+ (?:lbs?|gal)\b\.?\s*){3,}/;
const isItalicLine = (l) => l.runs.every((r) => r.role.style === 'em' && r.size >= 9);

function buildBlocks(flowItems) {
  const blocks = [];
  const notes = [];
  let prev = null; // previous line
  for (const [i, item] of flowItems.entries()) {
    if (item.kind === 'table') {
      const above = blocks.at(-1);
      // A table that goes on at the top of the next page.
      if (above?.type === 'table' && above.page === item.page - 1 && above.table.cols === item.table.cols) Object.assign(above, { page: item.page, table: { ...above.table, grid: joinGrids(above.table.grid, item.table.grid) } });
      else blocks.push({ type: 'table', page: item.page, table: item.table });
      prev = null;
      continue;
    }
    if (item.kind === 'note') {
      const note = { type: 'note', number: item.number, segments: [{ text: item.number, style: 'sup' }, { text: ' ', style: '' }] };
      for (const l of item.lines) appendLine(note, l.segments);
      notes.push({ ...note, page: item.page });
      continue;
    }
    if (item.kind === 'figure') {
      // A figure sits beside the text flow, never inside it: a paragraph that
      // runs past a figure into the next column is still one paragraph.
      blocks.push({ type: 'figure', figure: item.figure });
      continue;
    }
    const l = item.line;
    const sameColumn = prev && prev.page === l.page && prev.col === l.col;
    const gap = sameColumn ? prev.y - l.y : null;
    const last = blocks.findLast((b) => !['figure', 'table'].includes(b.type));
    const afterTable = blocks.at(-1)?.type === 'table';
    const firstText = l.segments[0].text.trim();
    if (isAppendix && addRow(blocks, l, flowItems.slice(i + 1).find((f) => f.kind === 'line')?.line)) { prev = l; continue; }
    if (isAppendix && !profile.word && l.role.type === 'body') {
      const next = flowItems.slice(i + 1).find((f) => f.kind === 'line')?.line;
      const entry = isWordList(part) ? /^strong/.test(l.runs[0].role.style) : isListLine(l, prev, next, last);
      l.listed = entry;
      if (entry) {
        const segments = l.segments.map((s) => (isWordList(part) ? { ...s, text: s.text.replace(/^\s+—/, '—') } : s));
        blocks.push({ type: 'item', ordered: false, marker: '•', x: l.x0, textX: l.x0, segments });
        prev = l;
        continue;
      }
    }

    if (l.role.type === 'heading') {
      if (last?.type === 'heading' && last.level === l.role.level && sameColumn && gap < l.runs[0].size * 1.6) {
        last.segments.push({ text: /[A-Za-z]-$|—$/.test(blockText(last)) ? '' : ' ', style: '' }, ...l.segments);
      } else {
        blocks.push({ type: 'heading', level: l.role.level, segments: [...l.segments] });
      }
    } else if (profile.word && isCodeLine(l)) {
      if (l.tabular) review.tableRows.splice(review.tableRows.indexOf(rowText(l)), 1);
      const row = { x: l.x0, segments: l.segments, runs: l.runs };
      if (last?.type === 'code' && blocks.at(-1) === last && sameReport(prev, l)) last.lines.push(...(gap > 17 ? [null] : []), row);
      else blocks.push({ type: 'code', lines: [row], segments: [] });
    } else if (profile.word && l.tabular && /^code/.test(l.segments[0].style)) {
      // "05008KT    Wind 50° at 8 kt": a code and what it means.
      blocks.push({ type: 'item', ordered: false, marker: '•', x: l.x0, textX: l.runs.at(-1).x, segments: l.segments });
      review.tableRows.splice(review.tableRows.indexOf(rowText(l)), 1);
    } else if (LIST_MARKER.test(firstText) && l.runs.length > 1 && l.runs[1].x - l.runs[0].x > (firstText === '•' ? 5 : 8)) {
      blocks.push({ type: 'item', ordered: firstText !== '•', marker: firstText, x: l.x0, textX: l.runs[1].x, segments: l.segments.slice(1).map((s, i) => (i === 0 ? { ...s, text: s.text.trimStart() } : s)) });
    } else {
      // Into the next column: the line above was full, or the sentence plainly goes on.
      const midSentence = last && !/[.!?:”"\])]\s*$/.test(blockText(last)) && /^[a-z]/.test(firstText);
      const fullPrevLine = prev && (prev.x1 - prev.colX > columnWidth * 0.9 || midSentence);
      const continues = !afterTable && !l.runs[0].role.opens && (last?.type === 'para' || last?.type === 'item')
        && prev?.role.type === 'body'
        && !(part.kind === 'glossary' && !sameColumn && l.segments[0].bold)
        // In one column, the only thing a sentence runs past is a figure.
        && (sameColumn ? gap < (profile.paragraphGap ?? 16) || (midSentence && last.type === 'item' && gap < 16 && Math.abs(l.x0 - last.textX) < 3) || (midSentence && (blocks.at(-1).type === 'figure' || (profile.margin && gap < 26 && prev.x1 - prev.colX > columnWidth * 0.85))) : fullPrevLine)
        // A line back at the margin ends a list item, unless it finishes its sentence.
        && !(last.type === 'item' && l.x0 - l.colX < 15 && !(sameColumn && Math.abs(l.x0 - last.textX) < 3) && (sameColumn ? gap < 16 : /[.!?]$/.test(blockText(last).trim())));
      // A whole line in italics with extra space under it is a fifth-level heading.
      const next = flowItems.slice(i + 1).find((f) => f.kind === 'line')?.line;
      const runIn = !profile.word && isItalicLine(l) && next && next.page === l.page && next.col === l.col && !isItalicLine(next)
        && l.y - next.y > 13.5 && l.y - next.y < 20 && (gap === null || gap > 13.5) && !/[.,;:\]]$/.test(l.segments.at(-1).text.trim());
      const lineText = l.segments.map((s) => s.text).join('');
      if (profile.margin && !profile.word && l.x0 - l.colX < 3 && l.runs.every((r) => r.role.style === 'strongem') && (gap === null || gap > 13.5 || prev.role.type === 'heading')) blocks.push({ type: 'heading', level: 4, segments: l.segments.map((s) => ({ ...s, style: '' })) });
      else if (runIn) blocks.push({ type: 'heading', level: 5, segments: l.segments.map((s) => ({ ...s, style: '' })) });
      else if (LEADER.test(lineText)) {
        // "Oil ........ 7.5 lb/US gal": a two-column table drawn with dots.
        blocks.push({ type: 'item', ordered: false, marker: '•', leader: true, segments: [{ text: lineText.trim().replace(LEADER, ': ').replace(/:: /, ': '), style: '' }] });
      } else if (continues && !last.leader) appendLine(last, l.segments);
      else blocks.push({ type: 'para', segments: [...l.segments] });
    }
    prev = l;
  }
  return placeNotes(blocks, notes);
}

/** Adds `l` to the table a list in two columns becomes (lists.mjs), and says whether it did. */
function addRow(blocks, l, next) {
  const open = blocks.at(-1)?.type === 'table' && blocks.at(-1).listed ? blocks.at(-1) : null;
  const row = listRow(l, next, open, Boolean(profile.word));
  if (!row) return false;
  if (row.more) {
    open.table.grid.at(-1)[1].text += ` ${inline(row.more)}`;
    return true;
  }
  const cells = row.cells.map(({ segments, bold }) => ({ text: inline(segments), bold }));
  if (open) open.table.grid.push(cells);
  else blocks.push({ type: 'table', listed: true, x: row.x, page: l.page, table: { cols: 2, grid: [cells] } });
  const reported = review.tableRows.indexOf(rowText(l));
  if (reported >= 0) review.tableRows.splice(reported, 1);
  return true;
}

/** One entry of a list set as bare lines: "Radio communications", under and over others like it. */
function isListLine(l, prev, next, last) {
  const text = (o) => o.segments.map((s) => s.text).join('').trim();
  const near = (a, b) => a && b && a.page === b.page && a.col === b.col && Math.abs(a.y - b.y) < 16;
  const starts = (o) => /^[A-Z]/.test(text(o));
  if (!starts(l) || /[.,:;]$/.test(text(l))) return false;
  if (near(l, next) && next.role.type === 'body' && !starts(next)) return false;
  return Boolean(prev?.listed || last?.type === 'heading') && (l.x1 - l.colX < columnWidth * 0.8 || Boolean(prev?.listed));
}

/** Puts each footnote under the block that refers to it, or under the figure whose caption does. */
function placeNotes(blocks, notes) {
  for (const note of notes) {
    const refers = (b) => b.segments?.some((s) => s.style === 'sup' && s.text.trim() === note.number) || b.figure?.notes?.includes(note.number);
    let at = blocks.findLastIndex(refers);
    if (at < 0) review.lostNotes.push(note.number);
    if (at < 0) at = blocks.length - 1;
    if (blocks[at].figure) blocks[at].figure.note = inline(note.segments);
    else blocks.splice(at + 1, 0, note);
  }
  return blocks;
}

const rowText = (l) => l.segments.map((s) => s.text.trim()).join(' | ').slice(0, 80);
const isCodeLine = (l) => l.runs.every((r) => /^code/.test(r.role.style ?? ''));

/** Coded weather reports keep their lines, their spacing and what is in bold. */
function codeHtml({ lines }) {
  const left = Math.min(...lines.filter(Boolean).map((l) => l.x));
  const rows = lines.map((l) => {
    if (!l) return '';
    let out = '';
    let col = 0;
    for (const r of l.runs) {
      const at = Math.round((r.x - left) / (r.size * 0.6)); // every character is this wide
      if (at > col) { out += ' '.repeat(at - col); col = at; }
      out += r.role.style === 'codestrong' ? `<strong>${escapeHtml(r.str)}</strong>` : escapeHtml(r.str);
      col += r.str.length;
    }
    return out;
  });
  // A blank line would end the block for Markdown.
  return `<pre class="coded">${rows.join('\n').replace(/\n(?=\n)/g, '\n&#8203;')}</pre>`;
}

/** What is drawn in a table's cell beside its text: a photograph, or a chart symbol where there are no words. */
async function cellPicture(page, t, row, c, boxes, height, n) {
  const at = t.rows.indexOf(row);
  let to = at + 1;
  while (t.rows[to]?.some((o) => o.col === c.col && o.up)) to++;
  const cell = { x0: t.xs[c.col] + 2, x1: t.xs[c.col + c.span] - 2, y0: t.ys[to] + 2, y1: t.ys[at] - 2 };
  const [w, h] = [cell.x1 - cell.x0, cell.y1 - cell.y0];
  if (c.up || w < 8 || h < 8) return null;
  const shade = (b) => b.kind === 'path' && (b.x1 - b.x0 > w * 0.8 || b.y1 - b.y0 > h * 0.8);
  // A picture may touch the border, or run a little way over it.
  const within = (b) => insideOf({ x0: (b.x0 + b.x1) / 2, x1: (b.x0 + b.x1) / 2, y0: (b.y0 + b.y1) / 2, y1: (b.y0 + b.y1) / 2 }, cell) && b.x1 - b.x0 < w + 8 && b.y1 - b.y0 < h + 8;
  const drawn = boxes.filter((b) => (b.kind === 'image' ? within(b) : !c.runs.length && insideOf(b, cell) && !shade(b)));
  if (!drawn.length) return null;
  const all = drawn.reduce(union);
  const box = { x0: Math.max(all.x0, cell.x0), y0: Math.max(all.y0, cell.y0), x1: Math.min(all.x1, cell.x1), y1: Math.min(all.y1, cell.y1) };
  if (box.x1 - box.x0 < 5 || box.y1 - box.y0 < 3) return null;
  const file = `table-${n}-${++pictures}.webp`;
  const size = await renderFigure(page, { box: { x0: box.x0 - 1, y0: box.y0 - 1, x1: box.x1 + 1, y1: box.y1 + 1 } }, height, join(figDir, file));
  // Shading drawn in strips is one flat colour, and no picture.
  const { channels } = await sharp(join(figDir, file)).stats();
  if (channels.every((c) => c.stdev < 12)) { await rm(join(figDir, file)); return null; }
  const name = (c.runs.length ? c : row.find((o) => o.runs.length))?.runs.map((r) => r.str).join(' ').trim();
  return `<img class="symbol" src="/figures/${handbookId}/${slug}/${file}" alt="${escapeHtml(name || 'Symbol')}" width="${size.width}" height="${size.height}">`;
}
let pictures = 0;

/** The text of a table's cells as Markdown. Pictures in cells are cut out as images. */
async function readTable(page, t, boxes, height, n) {
  const cols = t.xs.length - 1;
  const rows = [];
  for (const row of t.rows) {
    const cells = [];
    for (const c of row) {
      const lines = groupLines(c.runs);
      const paras = [];
      for (const [i, l] of lines.entries()) {
        const item = LIST_MARKER.test(l.segments[0].text.trim()) && l.segments.length > 1;
        const gap = i ? lines[i - 1].y - l.y : 0;
        if (!i || item || gap > l.runs[0].size * 1.45 || endsEarly(lines[i - 1], l, t.xs[c.col], t.xs[c.col + c.span])) paras.push({ segments: [...l.segments] });
        else appendLine(paras.at(-1), l.segments);
      }
      const picture = await cellPicture(page, t, row, c, boxes, height, n);
      cells.push({ ...c, text: [picture, ...paras.map((p) => inline(p.segments))].filter(Boolean).join('<br>'), bold: c.runs.length > 0 && c.runs.every((r) => /^(code)?strong/.test(r.role.style)) });
    }
    rows.push(cells);
  }
  return { cols, grid: fullGrid(rows, cols) };
}

// Joins a wrapped line onto a block. FAA text breaks lines only between words,
// so a trailing hyphen is a real hyphen ("high-" + "pressure").
function appendLine(block, segments) {
  // A space set on its own after the last word would hide the hyphen before it.
  while (block.segments.length > 1 && !block.segments.at(-1).text.trim()) block.segments.pop();
  const tail = block.segments.at(-1);
  const end = tail.text;
  if (/[A-Za-z]-\s*$/.test(end) && !/^(and|or|to)(\s|$)/.test(segments[0].text.trim())) {
    tail.text = end.trimEnd();
    review.hyphenJoins.push(`${end.trimEnd().split(/\s/).at(-1)}${segments[0].text.trim().split(/\s/)[0]}`);
  } else if (/\S[/_]$/.test(end) && /[./]/.test(end.split(/\s/).at(-1))) {
    review.urlJoins.push(`${end.split(/\s/).at(-1)}${segments[0].text.trim().split(/\s/)[0]}`);
  } else {
    block.segments.push({ text: ' ', style: '' });
  }
  block.segments.push({ ...segments[0], text: segments[0].text.trimStart() }, ...segments.slice(1));
}

const blockText = (b) => b.segments.map((s) => s.text).join('');

function placeFigures(blocks) {
  const out = blocks.filter((b) => b.type !== 'figure');
  for (const fig of blocks.filter((b) => b.type === 'figure')) {
    // "Figure 4-3", or one of a list: "Figures 10-6, 10-7, and 10-8".
    const ref = new RegExp(`Figures? (?:${LABEL}(?:,? and |, |–| through | to ))*${fig.figure.number}(?![\\d-])`);
    const at = !fig.figure.number ? -1 : out.findIndex((b) => (b.type === 'para' || b.type === 'item') && ref.test(blockText(b)));
    if (at >= 0 && !aloneUnderHeading(blocks, fig)) {
      // After any figure already placed here, so 10-6 comes before 10-7.
      const order = (b) => parseInt(b.figure.number?.split('-')[1] ?? 0, 10);
      let to = at + 1;
      while (out[to]?.type === 'figure' && order(out[to]) < order(fig)) to++;
      out.splice(to, 0, fig);
    } else {
      // Keep its layout position, after the block that preceded it.
      if (fig.figure.number && at < 0) review.unreferenced.push(fig.figure.number);
      const before = blocks.slice(0, blocks.indexOf(fig)).reverse().find((b) => out.includes(b));
      out.splice(before ? out.indexOf(before) + 1 : 0, 0, fig);
    }
  }
  return out;
}


function inline(segments) {
  const merged = [];
  for (let [i, s] of segments.entries()) {
    // Italics or bold going on over a line break.
    if (profile.word && i && s.text === ' ' && segments[i - 1].style === segments[i + 1]?.style) s = { ...s, style: segments[i - 1].style };
    const last = merged.at(-1);
    if (last && last.style === s.style) last.text += s.text;
    else merged.push({ ...s });
  }
  const cursive = (s) => profile.word && /em$/.test(s?.style ?? '') && s.text.trim();
  return merged.map(({ text, style }, i) => {
    // Bold inside italics: one pair of asterisks around it all, or Markdown cannot tell which ones close what.
    if (cursive({ text, style }) && (cursive(merged[i - 1]) || cursive(merged[i + 1]))) {
      const [, lead, core, trail] = text.match(/^(\s*)([\s\S]*?)(\s*)$/);
      const words = style === 'em' ? escapeMd(core) : `**${escapeMd(core)}**`;
      return `${lead}${cursive(merged[i - 1]) ? '' : '*'}${words}${cursive(merged[i + 1]) ? '' : '*'}${trail}`;
    }
    if (/^code/.test(style) && text.trim()) return text.replace(/\S.*\S|\S/, (code) => (style === 'code' ? `\`${code}\`` : `**\`${code}\`**`));
    const lead = text.match(/^\s*/)[0];
    const trail = text.match(/\s*$/)[0];
    if (style === 'html') return text;
    const core = escapeMd(text.trim());
    if (!core) return text;
    const wrap = { em: ['*', '*'], strong: ['**', '**'], strongem: ['***', '***'], sub: ['<sub>', '</sub>'], sup: ['<sup>', '</sup>'], ins: ['<ins>', '</ins>'] }[style] ?? ['', ''];
    return `${lead}${wrap[0]}${core}${wrap[1]}${trail}`;
  }).join('').replace(/([,.;])<\/sub>/g, '</sub>$1').replace(/\s+/g, ' ').trim();
}

/** "Figure 7-48." in front of a caption, with a number that corrects the FAA's marked. */
function figureLabel(number) {
  const corrected = review.misnumbered.some((m) => m.meant === number);
  return `<strong>Figure ${corrected ? `<ins>${number}</ins>` : number}.</strong>`;
}

function figureHtml(f) {
  const src = `/figures/${handbookId}/${slug}/${f.file}`;
  const attr = (t) => escapeHtml(t).replace(/"/g, '&quot;');
  const credit = f.creditFlag ? ' data-credit-review="true"' : '';
  if (!f.number) {
    return [
      `<figure id="${f.id}"${credit}>`,
      `<p><a href="${src}" class="figure-zoom"><img src="${src}" alt="${attr(rejoined(f.text) || 'Illustration')}" data-pagefind-index-attrs="alt" width="${f.width}" height="${f.height}" loading="lazy" decoding="async"></a></p>`,
      '</figure>',
    ].join('\n');
  }
  const caption = joinHyphens(f.captionText);
  const alt = attr(`Figure ${f.number}. ${caption}`);
  // Numbers dropped from between the halves of a word can leave them side by side.
  const words = rejoined(searchWords(rejoined(f.text)));
  const attrs = `${credit}${words ? ` data-figure-words="${attr(words)}" data-pagefind-index-attrs="data-figure-words"` : ''}`;
  return [
    `<figure id="figure-${f.number}"${attrs}>`,
    `<p><a href="${src}" class="figure-zoom"><img src="${src}" alt="${alt}" width="${f.width}" height="${f.height}" loading="lazy" decoding="async"></a><br>${figureLabel(f.number)} <em>${escapeHtml(caption)}</em></p>`,
    '</figure>',
  ].join('\n');
}

function escapeHtml(t) {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Nutshell finds a section by its heading's text, so a heading that repeats is
// given its parent's name: "Control" under "Effects of Adverse Balance" becomes
// "Control (Effects of Adverse Balance)". The first one keeps the FAA's wording.
// What is added is marked as this site's words (docs/our-words.md).
function qualifyRepeats(blocks) {
  const text = (b) => blockText(b).replace(/\s+/g, ' ').trim();
  const seen = new Set();
  const path = [];
  for (const b of blocks.filter((b) => b.type === 'heading')) {
    while (path.length && path.at(-1).level >= b.level) path.pop();
    const own = text(b);
    if (seen.has(normalize(own))) {
      const names = [...path].reverse().map((p) => p.name).filter((p) => normalize(p) !== normalize(own));
      let name = names.map((p) => `${own} (${p})`).find((c) => !seen.has(normalize(c)));
      for (let n = 2; !name; n++) if (!seen.has(normalize(`${own} (${n})`))) name = `${own} (${n})`;
      b.segments.push({ text: ' ', style: '' }, { text: name.slice(own.length + 1), style: 'ins' });
      review.renamed.push(name);
      review.addedLetters += letters(name.slice(own.length));
    }
    seen.add(normalize(text(b)));
    path.push({ level: b.level, name: own });
  }
}

function chapterMarkdown(blocks) {
  qualifyRepeats(blocks);
  const out = [];
  let over = '';
  for (const [i, b] of blocks.entries()) {
    if (b.type === 'heading') over = blockText(b).trim();
    if (isAppendix && b.type === 'figure' && !b.figure.number && !b.figure.text) b.figure.text = over;
    if (b.type === 'heading') out.push(`${'#'.repeat(b.level)} ${inline(b.segments)}`);
    else if (b.type === 'figure') out.push(figureHtml(b.figure), ...(b.figure.note ? [b.figure.note] : []));
    else if (b.type === 'code') out.push(codeHtml(b));
    else if (b.type === 'table') {
      const table = tableMarkdown(b.table.grid);
      if (!b.listed) review.letters += letters(table); // its cells were not counted as running text
      out.push(table);
    }
    else if (b.type === 'item') addItem(out, blocks, i);
    else out.push(inline(b.segments));
  }
  return out.join('\n\n');
}

/**
 * Adds the list item `blocks[i]` to `out`. Markdown has no lettered lists: "a."
 * under "1." is a nested list, which the stylesheet letters, and a lettered list
 * on its own is wrapped so the stylesheet knows it.
 */
function addItem(out, blocks, i) {
  const lettered = (b) => b?.type === 'item' && /^[a-z]/.test(b.marker);
  const b = blocks[i];
  const follows = blocks[i - 1]?.type === 'item';
  const at = b.marker.charCodeAt(0) - 96;
  let from = i;
  while (lettered(blocks[from])) from--;
  const nested = lettered(b) && blocks[from]?.type === 'item' && blocks[from].ordered;
  // In a book with one column, an item set further in belongs to the one before it.
  let indent = '';
  for (let [at, x] = [i - 1, b.x]; profile.word && blocks[at]?.type === 'item'; at--) {
    if (blocks[at].x > x - 10) continue;
    indent += blocks[at].ordered ? '   ' : '  ';
    x = blocks[at].x;
  }
  const line = `${indent}${lettered(b) ? `${nested ? '   ' : ''}${at}.` : b.ordered ? b.marker : '-'} ${inline(b.segments)}`;
  if (!lettered(b) || nested) {
    if (follows) out[out.length - 1] += `\n${line}`;
    else out.push(line);
    return;
  }
  if (lettered(blocks[i - 1])) out[out.length - 1] += `\n${line}`;
  else out.push('<div class="lettered">', line);
  if (!lettered(blocks[i + 1])) out.push('</div>');
}

// Glossary entries are paragraphs that open with a bold "Term." run; each
// becomes a heading so Nutshell can expand it by name.
function glossaryMarkdown(blocks) {
  const out = [];
  for (const [at, b] of blocks.entries()) {
    if (b.type === 'heading') { out.push(`## ${inline(b.segments)}`); continue; }
    if (b.type === 'item') { addItem(out, blocks, at); continue; }
    if (b.type !== 'para') { out.push(inline(b.segments)); continue; }
    // The bold run may carry bold subscripts: "Coefficient of lift (C<sub>L</sub>)."
    const termSegs = [];
    let i = 0;
    while (i < b.segments.length && (b.segments[i].bold || (termSegs.length && (!b.segments[i].text.trim() || (b.segments[i].text.trim() === '-' && b.segments[i + 1]?.bold))))) termSegs.push(b.segments[i++]);
    if (!termSegs.length) { out.push(inline(b.segments)); continue; }
    const last = termSegs.findLast((s) => s.text.trim());
    // Drop the full stop or colon that ends the term, but not the one in "A.C."
    const plain = termSegs.map((s) => s.text).join('').trim();
    if (/[.:]$/.test(plain) && !/\.[A-Za-z]+\.$/.test(plain)) last.text = last.text.replace(/[.:]\s*$/, '');
    out.push(`### ${inline(termSegs.map((s) => (s.style === 'strong' ? { ...s, style: '' } : s)))}`);
    out.push(inline(b.segments.slice(i)));
  }
  return out.join('\n\n')
    .replace(/\*\*\.\*\*/g, '') // a full stop left bold beside the real one
    // An entry with no space above it has joined the one before: "… otherwise specified. **Feeder facilities.** Used by …"
    .replace(/ \*\*([A-Z][^*]*)\.\*\* /g, '\n\n### $1\n\n');
}

/** Figure numbers skipped. A chapter's second section carries on from the first one's numbers. */
function figureGaps() {
  const nums = review.captions.map((n) => Number(n.split('-')[1].replace(/\D/g, '')));
  const from = part.section > 1 ? Math.min(...nums) : 1;
  return Array.from({ length: Math.max(0, Math.max(0, ...nums) - from + 1) }, (_, i) => i + from).filter((n) => !nums.includes(n));
}

/** What quality.mjs compares with the accepted conversion to spot lost content. */
function measure(markdown, lettersLost) {
  return {
    words: markdown.replace(/<figure[\s\S]*?<\/figure>/g, '').split(/\s+/).filter(Boolean).length,
    headings: (markdown.match(/^#+ /gm) ?? []).length,
    figures: review.figures.length,
    captionsWithoutArt: review.captions.filter((n) => !review.figures.some((f) => f.number === n)),
    emptyCaptions: review.figures.filter((f) => markdown.includes(`${figureLabel(f.number)} <em></em>`)).map((f) => f.number),
    figureNumberGaps: figureGaps(),
    slivers: review.figures.filter((f) => f.number && Math.min(f.width, f.height) < 40).map((f) => f.number),
    tableRows: review.tableRows,
    lostNotes: review.lostNotes,
    leftoverRuns: review.leftovers.length,
    leftoverWords: [...new Set(review.leftovers.flatMap((l) => l.text.match(/[A-Za-z]{4,}/g) ?? []))].sort(),
    lettersLost,
    // Stacked fractions come out as shuffled pieces; each needs a hand fix.
    garbledFormulas: markdown.split(/\n\n+/).filter((b) => !/^[#<-]/.test(b) || /^<su[bp]>/.test(b)).filter((b) => GARBLED_RE.test(b)).map((b) => b.slice(0, 80)),
    // Text at reading size that landed nowhere means a font the profile should know.
    unknownFonts: [...new Set(review.leftovers.filter((l) => l.size >= 9).map((l) => l.font))].sort(),
  };
}

function reviewMarkdown() {
  const lines = [`# Conversion review: ${handbookId}/${slug}`, '', `Source: ${part.pdf}`, ''];
  lines.push('## Figures', '', 'Check every crop by eye; "trimmed" means the crop was cut back to avoid body text.', '');
  lines.push('| Figure | Page | Raster image | Credit line | Crop | Size | Caption |', '|---|---|---|---|---|---|---|');
  for (const f of review.figures) lines.push(`| ${f.number ?? f.id} | ${f.page} | ${f.raster ? 'yes' : 'no'} | ${f.creditFlag ? '**REVIEW**' : 'no'} | ${f.trimmed ? 'trimmed' : 'graphics box'} | ${Math.round(f.bytes / 1024)} KB | ${f.captionText} |`);
  const missing = review.captions.filter((n) => !review.figures.some((f) => f.number === n));
  const gaps = figureGaps();
  lines.push('', '## Figures not converted', '', `Captions with no artwork found: ${missing.join(', ') || 'none'}. Numbers with no caption: ${gaps.join(', ') || 'none'}.`);
  lines.push(`Figures the text never mentions (placed by layout): ${review.unreferenced.join(', ') || 'none'}.`);
  lines.push(`Captions whose chapter number was corrected: ${review.misnumbered.map((m) => `${m.number} → ${m.meant}`).join(', ') || 'none'}.`);
  lines.push('', '## Symbols inside sentences', '', review.symbols.map((s) => `- ${s}`).join('\n') || 'None.');
  lines.push('', '## Table rows set as text', '', 'Each needs a hand fix that turns it into a table.', '', review.tableRows.map((r) => `- ${r}`).join('\n') || 'None.');
  lines.push('', '## Text not placed in the flow or in a figure', '');
  const byPage = Map.groupBy(review.leftovers, (l) => l.page);
  for (const [page, ls] of byPage) lines.push(`- p${page}, ${ls.length} runs, first at (${ls[0].x.toFixed(0)}, ${ls[0].y.toFixed(0)}): ${JSON.stringify(ls.map((l) => l.text).join(' | ').slice(0, 400))}`);
  if (!review.leftovers.length) lines.push('None.');
  lines.push('', '## Repeated headings given their parent\'s name', '', review.renamed.map((r) => `- ${r}`).join('\n') || 'None.');
  lines.push('', '## Line-end hyphens kept (check each is a real hyphen)', '');
  lines.push(review.hyphenJoins.length ? review.hyphenJoins.map((h) => `- ${h}`).join('\n') : 'None.');
  lines.push('', '## URLs joined across a line break', '');
  lines.push(review.urlJoins.length ? review.urlJoins.map((h) => `- ${h}`).join('\n') : 'None.');
  lines.push('', `## Hand fixes applied (sources/fixes/${handbookId}/${slug}.json)`, '');
  lines.push(review.fixes.length ? review.fixes.map((f) => `- ${f.why}`).join('\n') : 'None.');
  return `${lines.join('\n')}\n`;
}

// Last, so every helper above is initialized before it runs.
await main();
