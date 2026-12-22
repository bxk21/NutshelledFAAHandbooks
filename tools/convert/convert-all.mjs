// Converts every part in sources/handbooks.json, a few at a time, so a
// converter change can be checked against all of them with one `git diff`.
// Usage: npm run convert:all [-- <handbook>]
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';

const root = new URL('../..', import.meta.url).pathname;
const only = process.argv[2];
const handbooks = JSON.parse(await readFile(join(root, 'sources/handbooks.json'), 'utf8'));
const jobs = Object.entries(handbooks)
  .filter(([id]) => !only || id === only)
  .flatMap(([id, hb]) => hb.parts.map((p) => [id, p.slug]));

let failed = 0;
await Promise.all(Array.from({ length: Math.min(5, availableParallelism()) }, async () => {
  for (let job; (job = jobs.shift());) {
    const [id, slug] = job;
    await new Promise((done) => {
      execFile(process.execPath, [join(root, 'tools/convert/convert.mjs'), id, slug], (err, stdout, stderr) => {
        if (err) failed++;
        console.log(err ? `FAIL ${id}/${slug}\n${stderr.trim()}` : `ok   ${id}/${slug}: ${stdout.split('\n')[0].replace(/^wrote \S+ /, '')}`);
        done();
      });
    });
  }
}));
process.exit(failed ? 1 : 0);
