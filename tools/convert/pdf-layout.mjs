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

  // Walk the operator list keeping the current transform matrix, recording
  // the device-space box of every image and every filled/stroked path.
  const boxes = [];
  const stack = [];
  let ctm = IDENTITY;
  const { fnArray, argsArray } = opList;
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = argsArray[i];
    switch (fn) {
      case OPS.save: stack.push(ctm); break;
      case OPS.restore: ctm = stack.pop() ?? IDENTITY; break;
      case OPS.transform: ctm = multiply(ctm, args); break;
      case OPS.paintFormXObjectBegin:
        stack.push(ctm);
        if (args?.[0]) ctm = multiply(ctm, args[0]);
        break;
      case OPS.paintFormXObjectEnd: ctm = stack.pop() ?? IDENTITY; break;
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
      case OPS.paintImageMaskXObject:
      case OPS.paintSolidColorImageMask:
        boxes.push({ kind: 'image', ...transformBox(ctm, 0, 0, 1, 1) });
        break;
      case OPS.constructPath: {
        const minMax = args?.[2];
        if (!minMax || !Number.isFinite(minMax[0])) break;
        const [x0, y0, x1, y1] = minMax;
        boxes.push({ kind: 'path', ...transformBox(ctm, x0, y0, x1, y1) });
        break;
      }
      default: break;
    }
  }
  return { width, height, runs, boxes };
}
