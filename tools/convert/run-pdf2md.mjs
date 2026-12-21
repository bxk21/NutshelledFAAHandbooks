// Comparison baseline: converts a PDF with @opendocsg/pdf2md, unmodified.
// Usage: node tools/convert/run-pdf2md.mjs <file.pdf> <out.md>
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import pdf2md from '@opendocsg/pdf2md';

const [file, out] = process.argv.slice(2);
const started = performance.now();
const md = await pdf2md(new Uint8Array(await readFile(file)));
await mkdir(dirname(out), { recursive: true });
await writeFile(out, md);
console.log(`pdf2md: ${out} (${md.length} chars, ${Math.round(performance.now() - started)} ms)`);
