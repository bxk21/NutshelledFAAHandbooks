// Downloads every PDF listed in sources/handbooks.json into sources/pdf/ and
// checks its SHA-256, so a conversion always runs on the edition on record.
// Usage: node tools/fetch-pdfs.mjs
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { basename, join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const handbooks = JSON.parse(await readFile(join(root, 'sources/handbooks.json'), 'utf8'));
const dir = join(root, 'sources/pdf');
await mkdir(dir, { recursive: true });

let failed = false;
for (const [id, hb] of Object.entries(handbooks)) {
  for (const part of hb.parts) {
    const file = join(dir, basename(new URL(part.pdf).pathname));
    let bytes;
    try {
      await access(file);
      bytes = await readFile(file);
    } catch {
      const res = await fetch(part.pdf);
      if (!res.ok) throw new Error(`${part.pdf}: HTTP ${res.status}`);
      bytes = Buffer.from(await res.arrayBuffer());
      await writeFile(file, bytes);
    }
    const sha = createHash('sha256').update(bytes).digest('hex');
    const ok = sha === part.sha256;
    failed ||= !ok;
    console.log(`${ok ? 'ok  ' : 'DIFF'} ${id}/${part.slug} ${basename(file)}${ok ? '' : ` sha256=${sha} (expected ${part.sha256}): the FAA may have published a new revision`}`);
  }
}
process.exit(failed ? 1 : 0);
