// Reads one PDF page into plain data the converter can reason about:
// text runs (position, size, font) and the bounding boxes of everything drawn
// (images and vector paths), all in PDF user space (origin bottom-left, y up).
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { OPS, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const pdfjsDir = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));

// Without its wasm image decoders pdfjs silently draws some embedded images
// as a flat colour (PHAK Figure 4-1's photo came out as an orange square).
export async function openPdf(file) {
  return getDocument({
    data: new Uint8Array(await readFile(file)),
    verbosity: 0,
    fontExtraProperties: true,
    wasmUrl: `${join(pdfjsDir, 'wasm')}/`,
    iccUrl: `${join(pdfjsDir, 'iccs')}/`,
    cMapUrl: `${join(pdfjsDir, 'cmaps')}/`,
    standardFontDataUrl: `${join(pdfjsDir, 'standard_fonts')}/`,
  }).promise;
}

const IDENTITY = [1, 0, 0, 1, 0, 0];

function multiply(m, n) {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

function transformBox(m, x0, y0, x1, y1) {
  const pts = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => [
    m[0] * x + m[2] * y + m[4],
    m[1] * x + m[3] * y + m[5],
  ]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

// Subset fonts are named like "XGOTCU+Times-Roman"; the prefix is noise.
const baseFont = (name) => (name ?? '').replace(/^[A-Z]{6}\+/, '');

// pdfjs joins text whose size changes through the text matrix alone, so Word's
// subscripts vanish into the line ("VFE"). This finds each such small piece in
// the drawing steps, with the width of every glyph to locate it by.
function smallPieces(opList) {
  const pieces = [];
  const widths = new Map();
  let big = null;
  let piece = null;
  opList.fnArray.forEach((fn, i) => {
    const args = opList.argsArray[i];
    if (fn === OPS.setTextMatrix) {
      const m = args[0]?.length === undefined && typeof args[0] !== 'object' ? args : args[0];
      const size = Math.hypot(m[0], m[1]);
      piece = big && size >= 5 && size < big.size * 0.75 ? { x: m[4], y: m[5], size, str: '', line: { size: big.size } } : null;
      if (piece) pieces.push(piece);
      else {
        big = { size: Math.round(size * 10) / 10 };
        const last = pieces.at(-1);
        if (last && last.line.y === undefined) last.line.y = m[5]; // the line goes on from here
      }
    } else if (fn === OPS.showText) {
      for (const g of args[0]) {
        if (typeof g === 'number') continue;
        widths.set(g.unicode, g.width / 1000);
        if (piece) piece.str += g.unicode;
      }
    } else if ([OPS.moveText, OPS.nextLine, OPS.setLeadingMoveText, OPS.endText].includes(fn)) piece = null;
  });
  // A subscript is short; the comma or full stop set with it belongs to the line.
  return { pieces: pieces.filter((p) => p.str.trim().length < 8).map((p) => ({ ...p, str: p.str.match(/^\w+/)?.[0] })).filter((p) => p.str), widths };
}

/** Splits a run at the small pieces it swallowed, all of them or only those after text that `after` matches. */
function splitSmall(run, small) {
  const { pieces, widths, after } = small;
  // The run may begin with the small piece, and then all of it claims that size.
  const first = !after && pieces.find((p) => Math.abs(run.size - p.size) < 0.2 && Math.abs(p.x - run.x) < 1 && Math.abs(p.y - run.y) < 1 && run.str.startsWith(p.str) && run.str.trim().length > p.str.length);
  if (first) {
    const w = [...first.str].reduce((sum, c) => sum + (widths.get(c) ?? 0.5) * first.size, 0);
    return [{ ...run, w, str: first.str }, ...splitSmall({ ...run, x: run.x + w, w: run.w - w, y: Math.abs(first.line.y - run.y) < 5 ? first.line.y : run.y + 1.5, size: first.line.size, str: run.str.slice(first.str.length) }, small)];
  }
  const inside = pieces.filter((p) => run.size > p.size * 1.3 && p.x > run.x - 1 && p.x < run.x + run.w - 1 && p.y > run.y - 4 && p.y < run.y + 6 && run.str.includes(p.str)).sort((a, b) => a.x - b.x);
  if (!inside.length) return [run];
  // Where each character starts: glyph widths, with what justification added shared among the spaces.
  const natural = [...run.str].map((c) => (widths.get(c) ?? 0.5) * run.size);
  const spaces = run.str.split(' ').length - 1;
  const slack = (run.w - natural.reduce((a, b) => a + b, 0)) / (spaces || 1);
  const starts = [run.x];
  [...run.str].forEach((c, i) => starts.push(starts[i] + natural[i] + (c === ' ' ? slack : 0)));
  const out = [];
  let from = 0;
  const cut = (to) => { if (to > from) out.push({ ...run, x: starts[from], w: starts[to] - starts[from], str: run.str.slice(from, to) }); };
  for (const p of inside) {
    let at = -1;
    for (let i = run.str.indexOf(p.str, from); i >= 0; i = run.str.indexOf(p.str, i + 1)) if (at < 0 || Math.abs(starts[i] - p.x) < Math.abs(starts[at] - p.x)) at = i;
    if (at < 0 || Math.abs(starts[at] - p.x) > 6 || (after && !after.test(run.str.slice(0, at)))) continue;
    cut(at);
    out.push({ ...run, x: starts[at], w: starts[at + p.str.length] - starts[at], y: p.y, size: Math.round(p.size * 10) / 10, str: p.str });
    from = at + p.str.length;
  }
  cut(run.str.length);
  return out;
}

/** Puts the raised numerator of a fraction such as 1⁄2 on the line its slash stands on. */
export function joinFractions(runs) {
  for (const slash of runs.filter((r) => r.str.startsWith('⁄'))) {
    const top = runs.find((r) => /^\d+$/.test(r.str) && r.size < slash.size * 0.75 && Math.abs(r.x + r.w - slash.x) < 2 && r.y > slash.y && r.y - slash.y < slash.size / 2);
    if (!top) continue;
    // "1" and "1⁄2" stand close together: without a space they read as eleven halves.
    const whole = runs.some((r) => r !== top && /\d$/.test(r.str) && Math.abs(r.y - slash.y) < 1 && Math.abs(r.x + r.w - top.x) < 2);
    Object.assign(top, { y: slash.y, size: slash.size, font: slash.font, str: whole ? ` ${top.str}` : top.str });
  }
}

/** `resizedText`: look for subscripts pdfjs merged into their line (see smallPieces), or a pattern for the text before one. */
export async function readPage(page, { resizedText = false } = {}) {
  const opList = await page.getOperatorList();
  const text = await page.getTextContent();
  const [, , width, height] = page.view;

  const runs = [];
  const small = resizedText ? { ...smallPieces(opList), after: resizedText instanceof RegExp && resizedText } : { pieces: [] };
  for (const it of text.items) {
    if (!('str' in it) || !it.str.trim()) continue;
    const [a, b, , d, x, y] = it.transform;
    let font = it.fontName;
    try { font = page.commonObjs.get(it.fontName)?.name ?? font; } catch { /* font not resolved */ }
    const size = Math.round(Math.hypot(a, b) * 10) / 10 || Math.abs(d);
    runs.push(...splitSmall({ x, y, w: it.width, size, font: baseFont(font), str: it.str, up: Math.abs(a) < 0.01 && b > 0 }, small)); // up: set sideways, reading up the page
  }

  joinFractions(runs);

  // Walk the operator list keeping the current transform matrix and clip,
  // recording the visible box of every image and every filled/stroked path.
  // Artwork is often larger than the window it shows through (PHAK Figure
  // 10-9's photo runs off the page), so an unclipped box would swallow the
  // caption and the figure with it.
  const boxes = [];
  const stack = [];
  let ctm = IDENTITY;
  let clip = { x0: 0, y0: 0, x1: width, y1: height };
  let clipPending = false;
  const push = () => stack.push({ ctm, clip });
  const pop = () => { ({ ctm, clip } = stack.pop() ?? { ctm: IDENTITY, clip: { x0: 0, y0: 0, x1: width, y1: height } }); };
  const visible = (b) => ({ x0: Math.max(b.x0, clip.x0), y0: Math.max(b.y0, clip.y0), x1: Math.min(b.x1, clip.x1), y1: Math.min(b.y1, clip.y1) });
  const record = (kind, box) => {
    const v = visible(box);
    if (v.x1 >= v.x0 && v.y1 >= v.y0) boxes.push({ kind, ...v });
  };
  const { fnArray, argsArray } = opList;
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = argsArray[i];
    switch (fn) {
      case OPS.save: push(); break;
      case OPS.restore: pop(); break;
      case OPS.clip:
      case OPS.eoClip: clipPending = true; break;
      case OPS.transform: ctm = multiply(ctm, args); break;
      case OPS.paintFormXObjectBegin:
        push();
        if (args?.[0]) ctm = multiply(ctm, args[0]);
        break;
      case OPS.paintFormXObjectEnd: pop(); break;
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
      case OPS.paintImageMaskXObject:
      case OPS.paintSolidColorImageMask:
        record('image', transformBox(ctm, 0, 0, 1, 1));
        break;
      case OPS.shadingFill: // a gradient fills whatever the clip lets through
        boxes.push({ kind: 'path', ...clip });
        break;
      case OPS.constructPath: {
        const minMax = args?.[2];
        const setsClip = clipPending;
        clipPending = false;
        if (!minMax || !Number.isFinite(minMax[0])) break;
        const [x0, y0, x1, y1] = minMax;
        const box = transformBox(ctm, x0, y0, x1, y1);
        if (args[0] !== OPS.endPath) record('path', box);
        if (setsClip) clip = visible(box);
        break;
      }
      default: break;
    }
  }
  return { width, height, runs, boxes };
}

/**
 * The gaps a small picture may sit in on a printed line: between two pieces of
 * text, and before the first or after the last when the lines next to it start
 * further left or end further right. As [{ r, next, i }]: the text on each side
 * (an empty piece at the edge of the column) and the index of `r`.
 */
export function gapsInLine(line, lines) {
  const first = line.runs[0];
  const last = line.runs.at(-1);
  const edge = (x) => ({ x, w: 0, str: '' });
  const near = lines.filter((o) => o !== line && Math.abs(o.y - line.y) < 16 && o.runs[0].x < last.x + last.w && o.runs.at(-1).x + o.runs.at(-1).w > first.x);
  const left = Math.min(first.x, ...near.map((o) => o.runs[0].x));
  const right = Math.max(last.x + last.w, ...near.map((o) => o.runs.at(-1).x + o.runs.at(-1).w));
  return [
    { r: edge(left), next: first, i: -1 },
    ...line.runs.slice(1).map((next, i) => ({ r: line.runs[i], next, i })),
    { r: last, next: edge(right), i: line.runs.length - 1 },
  ];
}
