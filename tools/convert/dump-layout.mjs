// Debug aid: prints every text run of a PDF with page, position, size and font,
// so converter heuristics can be checked against what the PDF actually holds.
// Usage: node tools/convert/dump-layout.mjs <file.pdf> [firstPage] [lastPage]
import { openPdf } from './pdf-layout.mjs';

const [file, first = '1', last] = process.argv.slice(2);
const doc = await openPdf(file);
const lastPage = last ? Number(last) : doc.numPages;
console.log(`# ${file}: ${doc.numPages} pages`);
for (let n = Number(first); n <= lastPage; n++) {
  const page = await doc.getPage(n);
  const view = page.view;
  await page.getOperatorList(); // loads fonts so their real names resolve
  const tc = await page.getTextContent();
  console.log(`\n## page ${n} view=${view.join(',')}`);
  for (const it of tc.items) {
    if (!('str' in it) || !it.str.trim()) continue;
    const [a, , , d, x, y] = it.transform;
    let font = it.fontName;
    try { font = page.commonObjs.get(it.fontName).name ?? font; } catch { /* not loaded */ }
    console.log(`${x.toFixed(1).padStart(6)} ${y.toFixed(1).padStart(6)} s=${Math.abs(d || a).toFixed(1).padStart(5)} w=${it.width.toFixed(1).padStart(6)} ${font.padEnd(28)} ${JSON.stringify(it.str)}`);
  }
}
