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
import { openPdf, readPage } from './pdf-layout.mjs';
import { normalize } from '../../src/lib/nutshell-match.mjs';
import { PROFILES } from './profiles.mjs';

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

const review = { captions: [], figures: [], leftovers: [], hyphenJoins: [], urlJoins: [], pageLabels: [], fixes: [], unreferenced: [], renamed: [], misnumbered: [], tableRows: [] };
review.fixes = await loadFixes();
let columnWidth = 0;
const lineWidths = [];

async function main() {
const items = []; // flow items in reading order: lines and figures
for (let n = 1; n <= doc.numPages; n++) {
  const page = await doc.getPage(n);
  const { width, height, runs, boxes } = await readPage(page, profile);
  for (const r of runs) {
    r.role = profile.classify(r);
    if (r.role.text) r.str = r.role.text;
    // Numbers in heading type are the figures on an instrument's dial.
    if (r.role.type === 'heading' && /^[\d\s]+$/.test(r.str)) r.role = { type: 'figure' };
  }
  const label = runs.filter((r) => r.role.type === 'pageLabel').sort((a, b) => a.x - b.x).map((r) => r.str.trim()).join('');
  if (label) review.pageLabels.push(label);

  const figures = findFigures({ runs, boxes, width, height, page: n });
  for (const fig of figures) {
    fig.file = `${fig.id}.webp`;
    const size = await renderFigure(page, fig, height, join(figDir, fig.file));
    Object.assign(fig, size);
    review.figures.push(fig);
  }

  const inFigure = (r) => figures.some((f) => insideBox(r, f.box));
  const flow = runs.filter((r) => ['heading', 'body'].includes(r.role.type) && !inFigure(r) && !r.caption);
  for (const r of runs) {
    if ((r.role.type === 'figure' || (r.role.type === 'captionText' && !r.caption)) && !r.role.hidden && !inFigure(r)) review.leftovers.push({ page: n, x: r.x, y: r.y, text: r.str, font: r.font, size: r.size });
  }

  const split = columnSplit(runs, width, n);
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
      if (l.tabular) review.tableRows.push(l.segments.map((s) => s.text.trim()).join(' | ').slice(0, 80));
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
}

// Justified body lines all share one width; the most common width is the column's.
const counts = new Map();
for (const w of lineWidths) counts.set(w, (counts.get(w) ?? 0) + 1);
columnWidth = [...counts].sort((a, b) => b[1] - a[1])[0][0];

const blocks = buildBlocks(items);
const placed = placeFigures(blocks);
const body = applyFixes(part.kind === 'glossary' ? glossaryMarkdown(placed) : chapterMarkdown(placed));
const frontmatter = [
  '---',
  `title: ${JSON.stringify(part.title)}`,
  `handbook: ${handbookId}`,
  part.chapter ? `chapter: ${part.chapter}` : null,
  `kind: ${part.kind}`,
  `edition: ${handbook.edition}`,
  `source: ${part.pdf}`,
  review.pageLabels.length ? `pages: ${JSON.stringify(`${review.pageLabels[0]} to ${review.pageLabels.at(-1)}`)}` : null,
  '---',
  '',
].filter((l) => l !== null).join('\n');
await writeFile(join(contentDir, `${slug}.md`), `${frontmatter}\n${body}\n`);
const measured = measure(body);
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
  const counts = new Map();
  for (const r of runs.filter((r) => r.role.type === 'body' && r.size >= 9)) {
    const x = Math.round(r.x);
    counts.set(x, (counts.get(x) ?? 0) + 1);
  }
  const starts = [...counts].filter(([, n]) => n >= 3).map(([x]) => x).sort((a, b) => a - b);
  const parity = pageNumber % 2;
  // The right column's margin, minus slack for runs that start a hair early. The
  // last column of a table in the left half also starts a few lines at one place,
  // but there lines of the left column run across it.
  const body = runs.filter((r) => r.role.type === 'body' && r.size >= 9 && r.str.trim());
  const crossed = (x) => body.filter((r) => r.x < x - 6 && r.x + r.w > x + 2).length;
  let right = starts.find((x) => x - starts[0] > pageWidth / 3 && crossed(x) < 3);
  if (right) {
    // A right column that is all one list has its few markers left of that.
    const markers = body.filter((r) => LIST_MARKER.test(r.str.trim()) && r.x < right && r.x > right - 30 && crossed(r.x) < 3);
    right = Math.min(right, ...markers.map((r) => r.x));
    splitByParity[parity] = right - 6;
  }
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
const runBox = (r) => ({ x0: r.x, y0: r.y - r.size * 0.25, x1: r.x + r.w, y1: r.y + r.size * 0.8 });

// A figure is a caption ("Figure 4-3." + italic text) plus the drawn graphics
// directly above it. Graphics with no caption below (page backgrounds, rules)
// are not figures.
function findFigures({ runs, boxes, width, height, page }) {
  const pageArea = width * height;
  const clusters = [];
  for (const b of boxes) {
    // A page background, unless it is a picture in a layout that has none.
    if ((b.x1 - b.x0) * (b.y1 - b.y0) > (profile.margin && b.kind === 'image' ? 0.9 : 0.6) * pageArea) continue;
    if (b.x1 - b.x0 < 0.5 && b.y1 - b.y0 < 0.5) continue;
    const box = { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 };
    const hits = clusters.filter((c) => overlaps(c.box, box, 6));
    const merged = hits.reduce((acc, c) => ({ box: union(acc.box, c.box), raster: acc.raster || c.raster }), { box, raster: b.kind === 'image' });
    for (const h of hits) clusters.splice(clusters.indexOf(h), 1);
    clusters.push(merged);
  }

  const captions = [];
  for (const label of runs.filter((r) => r.role.type === 'captionLabel')) {
    let number = label.str.match(/(\d+-\d+[A-Z]?)/)[1];
    // The FAA misprints a caption's chapter now and then ("Figure 6-48" in chapter 7).
    if (part.chapter && Number(number.split('-')[0]) !== part.chapter) {
      const meant = `${part.chapter}-${number.split('-')[1]}`;
      review.misnumbered.push(`${number} → ${meant}`);
      number = meant;
    }
    const parts = [label];
    label.caption = true;
    let lineY = label.y;
    // A caption beside this one starts at its own label; stop before it.
    const right = Math.min(width, ...runs.filter((r) => r.role.type === 'captionLabel' && r.x > label.x + 5 && Math.abs(r.y - label.y) < 30).map((r) => r.x - 2));
    // A few captions are set as large as body italics (Figure 2-23).
    const large = runs.some((r) => isItalicBody(r) && Math.abs(r.y - label.y) < 2 && r.x > label.x && r.x - (label.x + label.w) < 8);
    const isText = (r) => r.role.type === 'captionText' || (large && isItalicBody(r));
    for (;;) {
      const next = runs.filter((r) => isText(r) && !r.caption && r.x < right
        && ((Math.abs(r.y - lineY) < 2 && r.x > label.x) || (lineY - r.y > 5 && lineY - r.y < 14 && Math.abs(r.x - label.x) < 3)));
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
      .map((r, i, all) => (i && r.size < 9 && all[i - 1].size > r.size ? '' : i && all[i - 1].size < 9 && r.size > all[i - 1].size && !/^\s/.test(r.str) ? '' : ' ') + r.str.trim()).join('').trim().replace(/\s+/g, ' ').replace(/ ([°.,])/g, '$1');
    review.captions.push(number);
    captions.push({ number, label, text, top: label.y + label.size, box: parts.map(runBox).reduce(union) });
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
    for (const r of runs.filter((r) => r.role.type === 'body' && r.size >= 9 && overlaps(runBox(r), fig.box))) {
      if (r.x + r.w / 2 < center) fig.box.x0 = Math.max(fig.box.x0, r.x + r.w + 4);
      else fig.box.x1 = Math.min(fig.box.x1, r.x - 4);
      fig.trimmed = true;
    }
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
    if (own.map((r) => r.str).join('').length < 40 || own.length < inside.length / 2) continue;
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

/** The distinct words in a drawing, for the search index; numbers are not worth indexing. */
function searchWords(text) {
  const seen = new Map();
  for (const [w] of text.matchAll(/[A-Za-z][A-Za-z'’/-]{2,}/g)) if (!seen.has(w.toLowerCase())) seen.set(w.toLowerCase(), w);
  return [...seen.values()].join(' ');
}

async function renderFigure(page, fig, pageHeight, file) {
  const viewport = page.getViewport({ scale: RENDER_SCALE });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  const left = Math.floor(fig.box.x0 * RENDER_SCALE);
  const top = Math.floor((pageHeight - fig.box.y1) * RENDER_SCALE);
  const w = Math.min(canvas.width - left, Math.ceil((fig.box.x1 - fig.box.x0) * RENDER_SCALE));
  const h = Math.min(canvas.height - top, Math.ceil((fig.box.y1 - fig.box.y0) * RENDER_SCALE));
  const png = canvas.toBuffer('image/png');
  // Extract first, then trim plain margins (an image box larger than its artwork).
  const cropped = await sharp(png).extract({ left, top, width: w, height: h }).png().toBuffer();
  const info = await sharp(cropped).trim({ threshold: 8 }).webp({ quality: 80 }).toFile(file);
  // Display at 1.5 CSS px per PDF point: the printed size on a typical screen.
  const toCss = (px) => Math.round((px / RENDER_SCALE) * 1.5);
  return { width: toCss(info.width), height: toCss(info.height), bytes: info.size };
}

function groupLines(runs) {
  const sorted = [...runs].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const r of sorted) {
    const small = r.role.type === 'body' && r.size < 9;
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
      l.segments.push({ text: space + r.str, style, bold });
      prevEnd = r.x + r.w;
    }
  }
  return lines.sort((a, b) => b.y - a.y);
}

const LIST_MARKER = /^(•|\d+\.|[a-z]\.)$/;
const GARBLED_RE = /=\s*=|^\.\s\.|=\s*\d$|^(<su[bp]>|\d\s)[^.]{0,30}.*=|^(flight hours|NM|knots)\S* specific/;
const LEADER = /\s*(?:\.\s?){5,}\s*/;
const isItalicLine = (l) => l.runs.every((r) => r.role.style === 'em' && r.size >= 9);

function buildBlocks(flowItems) {
  const blocks = [];
  let prev = null; // previous line
  for (const [i, item] of flowItems.entries()) {
    if (item.kind === 'figure') {
      // A figure sits beside the text flow, never inside it: a paragraph that
      // runs past a figure into the next column is still one paragraph.
      blocks.push({ type: 'figure', figure: item.figure });
      continue;
    }
    const l = item.line;
    const sameColumn = prev && prev.page === l.page && prev.col === l.col;
    const gap = sameColumn ? prev.y - l.y : null;
    const last = blocks.findLast((b) => b.type !== 'figure');
    const firstText = l.segments[0].text.trim();

    if (l.role.type === 'heading') {
      if (last?.type === 'heading' && last.level === l.role.level && sameColumn && gap < l.runs[0].size * 1.6) {
        last.segments.push({ text: /[A-Za-z]-$|—$/.test(blockText(last)) ? '' : ' ', style: '' }, ...l.segments);
      } else {
        blocks.push({ type: 'heading', level: l.role.level, segments: [...l.segments] });
      }
    } else if (LIST_MARKER.test(firstText) && l.runs.length > 1 && l.runs[1].x - l.runs[0].x > (firstText === '•' ? 5 : 8)) {
      blocks.push({ type: 'item', ordered: firstText !== '•', marker: firstText, segments: l.segments.slice(1).map((s, i) => (i === 0 ? { ...s, text: s.text.trimStart() } : s)) });
    } else {
      // Into the next column: the line above was full, or the sentence plainly goes on.
      const midSentence = last && !/[.!?:”"\])]\s*$/.test(blockText(last)) && /^[a-z]/.test(firstText);
      const fullPrevLine = prev && (prev.x1 - prev.colX > columnWidth * 0.9 || midSentence);
      const continues = (last?.type === 'para' || last?.type === 'item')
        && prev?.role.type === 'body'
        && !(part.kind === 'glossary' && !sameColumn && l.segments[0].bold)
        // In one column, the only thing a sentence runs past is a figure.
        && (sameColumn ? gap < (profile.paragraphGap ?? 16) || (midSentence && (blocks.at(-1).type === 'figure' || (profile.margin && gap < 26 && prev.x1 - prev.colX > columnWidth * 0.85))) : fullPrevLine)
        // A line back at the margin ends a list item, unless it finishes its sentence.
        && !(last.type === 'item' && l.x0 - l.colX < 15 && (sameColumn ? gap < 16 : /[.!?]$/.test(blockText(last).trim())));
      // A whole line in italics with extra space under it is a fifth-level heading.
      const next = flowItems.slice(i + 1).find((f) => f.kind === 'line')?.line;
      const runIn = isItalicLine(l) && next && next.page === l.page && next.col === l.col && !isItalicLine(next)
        && l.y - next.y > 13.5 && l.y - next.y < 20 && (gap === null || gap > 13.5) && !/[.,;:\]]$/.test(l.segments.at(-1).text.trim());
      const lineText = l.segments.map((s) => s.text).join('');
      if (profile.margin && l.x0 - l.colX < 3 && l.runs.every((r) => r.role.style === 'strongem') && (gap === null || gap > 13.5 || prev.role.type === 'heading')) blocks.push({ type: 'heading', level: 4, segments: l.segments.map((s) => ({ ...s, style: '' })) });
      else if (runIn) blocks.push({ type: 'heading', level: 5, segments: l.segments.map((s) => ({ ...s, style: '' })) });
      else if (LEADER.test(lineText)) {
        // "Oil ........ 7.5 lb/US gal": a two-column table drawn with dots.
        blocks.push({ type: 'item', ordered: false, marker: '•', leader: true, segments: [{ text: lineText.trim().replace(LEADER, ': ').replace(/:: /, ': '), style: '' }] });
      } else if (continues && !last.leader) appendLine(last, l.segments);
      else blocks.push({ type: 'para', segments: [...l.segments] });
    }
    prev = l;
  }
  return blocks;
}

// Joins a wrapped line onto a block. FAA text breaks lines only between words,
// so a trailing hyphen is a real hyphen ("high-" + "pressure").
function appendLine(block, segments) {
  const tail = block.segments.at(-1);
  const end = tail.text;
  if (/[A-Za-z]-$/.test(end)) {
    review.hyphenJoins.push(`${end.split(/\s/).at(-1)}${segments[0].text.trim().split(/\s/)[0]}`);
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
    const ref = new RegExp(`Figures? (?:\\d+-\\d+(?:,? and |, |–| through | to ))*${fig.figure.number}(?![\\d-])`);
    const at = !fig.figure.number ? -1 : out.findIndex((b) => (b.type === 'para' || b.type === 'item') && ref.test(blockText(b)));
    if (at >= 0) {
      // After any figure already placed here, so 10-6 comes before 10-7.
      const order = (b) => parseInt(b.figure.number?.split('-')[1] ?? 0, 10);
      let to = at + 1;
      while (out[to]?.type === 'figure' && order(out[to]) < order(fig)) to++;
      out.splice(to, 0, fig);
    } else {
      // Unreferenced: keep its layout position, after the block that preceded it.
      if (fig.figure.number) review.unreferenced.push(fig.figure.number);
      const before = blocks.slice(0, blocks.indexOf(fig)).reverse().find((b) => out.includes(b));
      out.splice(before ? out.indexOf(before) + 1 : 0, 0, fig);
    }
  }
  return out;
}

function escapeMd(text) {
  return text.replace(/([\\`*_[\]<>])/g, '\\$1');
}

function inline(segments) {
  const merged = [];
  for (const s of segments) {
    const last = merged.at(-1);
    if (last && last.style === s.style) last.text += s.text;
    else merged.push({ ...s });
  }
  return merged.map(({ text, style }) => {
    const lead = text.match(/^\s*/)[0];
    const trail = text.match(/\s*$/)[0];
    const core = escapeMd(text.trim());
    if (!core) return text;
    const wrap = { em: ['*', '*'], strong: ['**', '**'], strongem: ['***', '***'], sub: ['<sub>', '</sub>'], sup: ['<sup>', '</sup>'] }[style] ?? ['', ''];
    return `${lead}${wrap[0]}${core}${wrap[1]}${trail}`;
  }).join('').replace(/([,.;])<\/sub>/g, '</sub>$1').replace(/\s+/g, ' ').trim();
}

function figureHtml(f) {
  const src = `/figures/${handbookId}/${slug}/${f.file}`;
  const attr = (t) => escapeHtml(t).replace(/"/g, '&quot;');
  const credit = f.creditFlag ? ' data-credit-review="true"' : '';
  if (!f.number) {
    return [
      `<figure id="${f.id}"${credit}>`,
      `<p><a href="${src}" class="figure-zoom"><img src="${src}" alt="${attr(f.text)}" data-pagefind-index-attrs="alt" width="${f.width}" height="${f.height}" loading="lazy" decoding="async"></a></p>`,
      '</figure>',
    ].join('\n');
  }
  const alt = attr(`Figure ${f.number}. ${f.captionText}`);
  const words = searchWords(f.text);
  const attrs = `${credit}${words ? ` data-figure-words="${attr(words)}" data-pagefind-index-attrs="data-figure-words"` : ''}`;
  return [
    `<figure id="figure-${f.number}"${attrs}>`,
    `<p><a href="${src}" class="figure-zoom"><img src="${src}" alt="${alt}" width="${f.width}" height="${f.height}" loading="lazy" decoding="async"></a><br><strong>Figure ${f.number}.</strong> <em>${escapeHtml(f.captionText)}</em></p>`,
    '</figure>',
  ].join('\n');
}

function escapeHtml(t) {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Nutshell finds a section by its heading's text, so a heading that repeats is
// given its parent's name: "Control" under "Effects of Adverse Balance" becomes
// "Control (Effects of Adverse Balance)". The first one keeps the FAA's wording.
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
      b.segments.push({ text: name.slice(own.length), style: '' });
      review.renamed.push(name);
    }
    seen.add(normalize(text(b)));
    path.push({ level: b.level, name: own });
  }
}

function chapterMarkdown(blocks) {
  qualifyRepeats(blocks);
  const out = [];
  let prevType = null;
  for (const b of blocks) {
    if (b.type === 'heading') out.push(`${'#'.repeat(b.level)} ${inline(b.segments)}`);
    else if (b.type === 'figure') out.push(figureHtml(b.figure));
    else if (b.type === 'item') {
      const line = `${b.ordered ? `${b.marker}` : '-'} ${inline(b.segments)}`;
      if (prevType === 'item') out[out.length - 1] += `\n${line}`;
      else out.push(line);
    } else out.push(inline(b.segments));
    prevType = b.type;
  }
  return out.join('\n\n');
}

// Glossary entries are paragraphs that open with a bold "Term." run; each
// becomes a heading so Nutshell can expand it by name.
function glossaryMarkdown(blocks) {
  const out = [];
  for (const b of blocks) {
    if (b.type === 'heading') { out.push(`## ${inline(b.segments)}`); continue; }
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
  return out.join('\n\n');
}

/** What quality.mjs compares with the accepted conversion to spot lost content. */
function measure(markdown) {
  const nums = review.captions.map((n) => Number(n.split('-')[1].replace(/\D/g, '')));
  return {
    words: markdown.replace(/<figure[\s\S]*?<\/figure>/g, '').split(/\s+/).filter(Boolean).length,
    headings: (markdown.match(/^#+ /gm) ?? []).length,
    figures: review.figures.length,
    captionsWithoutArt: review.captions.filter((n) => !review.figures.some((f) => f.number === n)),
    emptyCaptions: review.figures.filter((f) => markdown.includes(`<strong>Figure ${f.number}.</strong> <em></em>`)).map((f) => f.number),
    figureNumberGaps: Array.from({ length: Math.max(0, ...nums) }, (_, i) => i + 1).filter((n) => !nums.includes(n)),
    tableRows: review.tableRows,
    leftoverRuns: review.leftovers.length,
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
  const nums = review.captions.map((n) => Number(n.split('-')[1].replace(/\D/g, '')));
  const gaps = Array.from({ length: Math.max(0, ...nums) }, (_, i) => i + 1).filter((n) => !nums.includes(n));
  lines.push('', '## Figures not converted', '', `Captions with no artwork found: ${missing.join(', ') || 'none'}. Numbers with no caption: ${gaps.join(', ') || 'none'}.`);
  lines.push(`Figures the text never mentions (placed by layout): ${review.unreferenced.join(', ') || 'none'}.`);
  lines.push(`Captions whose chapter number was corrected: ${review.misnumbered.join(', ') || 'none'}.`);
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
