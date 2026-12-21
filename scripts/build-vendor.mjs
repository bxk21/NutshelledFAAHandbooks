// Minifies the patched Nutshell into public/vendor/ before dev and build.
// It cannot go through Astro's bundler: Nutshell assigns undeclared variables
// (`failsafe = 10;` in createBubble), which throws once it runs as an ES module.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { minify } from 'terser';

const root = new URL('..', import.meta.url);
const source = await readFile(new URL('src/vendor/nutshell.js', root), 'utf8');
const { code } = await minify(source, { module: false, compress: true, mangle: true, format: { comments: /@license|CC0|PATCH/ } });
await mkdir(new URL('public/vendor/', root), { recursive: true });
await writeFile(new URL('public/vendor/nutshell.min.js', root), code);
console.log(`public/vendor/nutshell.min.js: ${Math.round(source.length / 1024)} KB -> ${Math.round(code.length / 1024)} KB`);
