// Debug aid: prints the drawn-graphics boxes of each page, merged where they touch.
// Usage: node tools/convert/dump-boxes.mjs <file.pdf>
import { openPdf, readPage } from './pdf-layout.mjs';

const doc = await openPdf(process.argv[2]);
for (let n = 1; n <= doc.numPages; n++) {
  const { boxes, width, height } = await readPage(await doc.getPage(n));
  const kinds = boxes.reduce((acc, b) => ({ ...acc, [b.kind]: (acc[b.kind] ?? 0) + 1 }), {});
  const big = boxes.filter((b) => (b.x1 - b.x0) * (b.y1 - b.y0) > 0.6 * width * height);
  const merged = [];
  for (const b of boxes.filter((b) => !big.includes(b))) {
    const hit = merged.find((m) => b.x0 <= m.x1 + 6 && b.x1 >= m.x0 - 6 && b.y0 <= m.y1 + 6 && b.y1 >= m.y0 - 6);
    if (hit) Object.assign(hit, { x0: Math.min(hit.x0, b.x0), y0: Math.min(hit.y0, b.y0), x1: Math.max(hit.x1, b.x1), y1: Math.max(hit.y1, b.y1), n: hit.n + 1 });
    else merged.push({ ...b, n: 1 });
  }
  console.log(`page ${n}: ${JSON.stringify(kinds)} pageSized=${big.length}`);
  for (const m of merged) console.log(`  [${m.x0.toFixed(0)},${m.y0.toFixed(0)} – ${m.x1.toFixed(0)},${m.y1.toFixed(0)}] n=${m.n}`);
}
