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
import { PROFILES } from './profiles.mjs';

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

const review = { figures: [], leftovers: [], hyphenJoins: [], urlJoins: [], pageLabels: [], fixes: [] };
review.fixes = await loadFixes();
let columnWidth = 0;
const lineWidths = [];

async function main() {
const items = []; // flow items in reading order: lines and figures
for (let n = 1; n <= doc.numPages; n++) {
  const page = await doc.getPage(n);
  const { width, height, runs, boxes } = await readPage(page);
  for (const r of runs) r.role = profile.classify(r);
  for (const r of runs.filter((r) => r.role.type === 'pageLabel')) review.pageLabels.push(r.str.trim());

  const figures = findFigures({ runs, boxes, width, height, page: n });
  for (const fig of figures) {
    fig.file = `figure-${fig.number}.webp`;
    const size = await renderFigure(page, fig, height, join(figDir, fig.file));
    Object.assign(fig, size);
    review.figures.push(fig);
  }

  const inFigure = (r) => figures.some((f) => insideBox(r, f.box));
  const flow = runs.filter((r) => ['heading', 'body'].includes(r.role.type) && !inFigure(r) && !r.caption);
  for (const r of runs) {
    if (r.role.type === 'figure' && !inFigure(r)) review.leftovers.push({ page: n, x: r.x, y: r.y, text: r.str });
  }

  const split = columnSplit(runs, width, n);
  for (const col of [0, 1]) {
    const colRuns = flow.filter((r) => columnOf(r, split) === col);
    const lines = groupLines(colRuns);
    const colX = Math.min(...lines.map((l) => l.x0));
    for (const l of lines) {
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
await writeFile(join(reviewDir, `${slug}.review.md`), reviewMarkdown());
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
  const counts = new Map();
  for (const r of runs.filter((r) => r.role.type === 'body' && r.size >= 9)) {
    const x = Math.round(r.x);
    counts.set(x, (counts.get(x) ?? 0) + 1);
  }
  const starts = [...counts].filter(([, n]) => n >= 3).map(([x]) => x).sort((a, b) => a - b);
  const parity = pageNumber % 2;
  if (starts.length && starts.at(-1) - starts[0] > pageWidth / 3) {
    // Right column's margin, minus slack for runs that start a hair early.
    splitByParity[parity] = starts.find((x) => x - starts[0] > pageWidth / 3) - 6;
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
const runBox = (r) => ({ x0: r.x, y0: r.y - r.size * 0.25, x1: r.x + r.w, y1: r.y + r.size * 0.8 });

// A figure is a caption ("Figure 4-3." + italic text) plus the drawn graphics
// directly above it. Graphics with no caption below (page backgrounds, rules)
// are not figures.
function findFigures({ runs, boxes, width, height, page }) {
  const pageArea = width * height;
  const clusters = [];
  for (const b of boxes) {
    if ((b.x1 - b.x0) * (b.y1 - b.y0) > 0.6 * pageArea) continue;
    if (b.x1 - b.x0 < 0.5 && b.y1 - b.y0 < 0.5) continue;
    const box = { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 };
    const hits = clusters.filter((c) => overlaps(c.box, box, 6));
    const merged = hits.reduce((acc, c) => ({ box: union(acc.box, c.box), raster: acc.raster || c.raster }), { box, raster: b.kind === 'image' });
    for (const h of hits) clusters.splice(clusters.indexOf(h), 1);
    clusters.push(merged);
  }

  const captions = [];
  for (const label of runs.filter((r) => r.role.type === 'captionLabel')) {
    const number = label.str.match(/(\d+-\d+)/)[1];
    const parts = [label];
    label.caption = true;
    let lineY = label.y;
    for (;;) {
      const next = runs.filter((r) => r.role.type === 'captionText' && !r.caption
        && ((Math.abs(r.y - lineY) < 2 && r.x > label.x) || (lineY - r.y > 5 && lineY - r.y < 14 && Math.abs(r.x - label.x) < 3)));
      if (!next.length) break;
      for (const r of next) { r.caption = true; parts.push(r); }
      lineY = Math.min(...next.map((r) => r.y));
    }
    const text = parts.slice(1).sort((a, b) => b.y - a.y || a.x - b.x).map((r) => r.str.trim()).join(' ').replace(/\s+/g, ' ');
    captions.push({ number, label, text, top: label.y + label.size, box: parts.map(runBox).reduce(union) });
  }

  const figures = [];
  for (const c of clusters) {
    // The caption sits under the graphics, or over their bottom edge when a
    // photo bleeds behind it (Figure 4-8).
    const below = captions
      .filter((cap) => cap.top <= c.box.y0 + 25 && cap.top < (c.box.y0 + c.box.y1) / 2 && c.box.y0 - cap.top < 60
        && cap.box.x0 < c.box.x1 && cap.box.x1 + 150 > c.box.x0)
      .sort((a, b) => Math.abs(c.box.y0 - a.top) - Math.abs(c.box.y0 - b.top));
    if (!below.length) continue;
    const cap = below[0];
    let fig = figures.find((f) => f.caption === cap);
    if (!fig) figures.push(fig = { number: cap.number, caption: cap, page, box: c.box, raster: false });
    fig.box = union(fig.box, c.box);
    fig.raster ||= c.raster;
  }

  for (const fig of figures) {
    // Labels drawn as text belong to the figure even when they sit just outside its strokes.
    const labels = runs.filter((r) => r.role.type === 'figure' && overlaps(runBox(r), fig.box, 10));
    for (const r of labels) fig.box = union(fig.box, runBox(r));
    fig.labels = labels.map((r) => r.str.trim());
    // A photo's bounding box can run behind the neighbouring column (Figure
    // 4-8); trim the crop back to the edge of any body line it overlaps.
    const center = (fig.box.x0 + fig.box.x1) / 2;
    for (const r of runs.filter((r) => r.role.type === 'body' && r.size >= 9 && overlaps(runBox(r), fig.box))) {
      if (r.x + r.w / 2 < center) fig.box.x0 = Math.max(fig.box.x0, r.x + r.w + 4);
      else fig.box.x1 = Math.min(fig.box.x1, r.x - 4);
      fig.trimmed = true;
    }
    fig.box = { x0: Math.max(0, fig.box.x0 - 3), y0: Math.max(fig.caption.top + 1, fig.box.y0 - 3), x1: Math.min(width, fig.box.x1 + 3), y1: Math.min(height, fig.box.y1 + 3) };
    fig.captionText = fig.caption.text;
    fig.creditFlag = [fig.captionText, ...fig.labels].some((t) => /©|copyright|courtesy|photo(graph)? by|image by|source:/i.test(t));
    delete fig.caption;
  }
  return figures;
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

function buildBlocks(flowItems) {
  const blocks = [];
  let prev = null; // previous line
  for (const item of flowItems) {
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
        last.segments.push({ text: ' ', style: '' }, ...l.segments);
      } else {
        blocks.push({ type: 'heading', level: l.role.level, segments: [...l.segments] });
      }
    } else if (LIST_MARKER.test(firstText) && l.runs.length > 1 && l.runs[1].x - l.runs[0].x > 8) {
      blocks.push({ type: 'item', ordered: firstText !== '•', marker: firstText, segments: l.segments.slice(1).map((s, i) => (i === 0 ? { ...s, text: s.text.trimStart() } : s)) });
    } else {
      const fullPrevLine = prev && prev.x1 - prev.colX > columnWidth * 0.9;
      const continues = (last?.type === 'para' || last?.type === 'item')
        && prev?.role.type === 'body'
        && (sameColumn ? gap < 16 : fullPrevLine)
        && !(last.type === 'item' && sameColumn && l.x0 - l.colX < 15);
      if (continues) appendLine(last, l.segments);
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
    const ref = new RegExp(`Figure ${fig.figure.number}(?![\\d-])`);
    const at = out.findIndex((b) => (b.type === 'para' || b.type === 'item') && ref.test(blockText(b)));
    if (at >= 0) {
      out.splice(at + 1, 0, fig);
    } else {
      // Unreferenced: keep its layout position, after the block that preceded it.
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
  }).join('').replace(/\s+/g, ' ').trim();
}

function figureHtml(f) {
  const src = `/figures/${handbookId}/${slug}/${f.file}`;
  const alt = `Figure ${f.number}. ${f.captionText}`.replace(/"/g, '&quot;');
  const attrs = f.creditFlag ? ' data-credit-review="true"' : '';
  return [
    `<figure id="figure-${f.number}"${attrs}>`,
    `<p><a href="${src}" class="figure-zoom"><img src="${src}" alt="${alt}" width="${f.width}" height="${f.height}" loading="lazy" decoding="async"></a><br><strong>Figure ${f.number}.</strong> <em>${escapeHtml(f.captionText)}</em></p>`,
    '</figure>',
  ].join('\n');
}

function escapeHtml(t) {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function chapterMarkdown(blocks) {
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
    while (i < b.segments.length && (b.segments[i].bold || (termSegs.length && !b.segments[i].text.trim()))) termSegs.push(b.segments[i++]);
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

function reviewMarkdown() {
  const lines = [`# Conversion review: ${handbookId}/${slug}`, '', `Source: ${part.pdf}`, ''];
  lines.push('## Figures', '', 'Check every crop by eye; "trimmed" means the crop was cut back to avoid body text.', '');
  lines.push('| Figure | Page | Raster image | Credit line | Crop | Size | Caption |', '|---|---|---|---|---|---|---|');
  for (const f of review.figures) lines.push(`| ${f.number} | ${f.page} | ${f.raster ? 'yes' : 'no'} | ${f.creditFlag ? '**REVIEW**' : 'no'} | ${f.trimmed ? 'trimmed' : 'graphics box'} | ${Math.round(f.bytes / 1024)} KB | ${f.captionText} |`);
  lines.push('', '## Text not placed in the flow or in a figure', '');
  for (const l of review.leftovers) lines.push(`- p${l.page} (${l.x.toFixed(0)}, ${l.y.toFixed(0)}): ${JSON.stringify(l.text)}`);
  if (!review.leftovers.length) lines.push('None.');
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
