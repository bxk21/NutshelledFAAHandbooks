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

export async function readPage(page) {
  const opList = await page.getOperatorList();
  const text = await page.getTextContent();
  const [, , width, height] = page.view;

  const runs = [];
  for (const it of text.items) {
    if (!('str' in it) || !it.str.trim()) continue;
    const [a, b, , d, x, y] = it.transform;
    let font = it.fontName;
    try { font = page.commonObjs.get(it.fontName)?.name ?? font; } catch { /* font not resolved */ }
    const size = Math.round(Math.hypot(a, b) * 10) / 10 || Math.abs(d);
    runs.push({ x, y, w: it.width, size, font: baseFont(font), str: it.str });
  }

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
