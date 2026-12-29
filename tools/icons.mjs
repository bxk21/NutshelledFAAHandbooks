// Draws public/icon.svg, the tab icon, as the two pictures some browsers want
// instead: favicon.ico (Safari, and anything that asks for it by name) and
// apple-touch-icon.png (a phone's home screen). Run it after changing the
// drawing, and commit what it writes: node tools/icons.mjs
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const publicDir = new URL('../public/', import.meta.url);
const svg = await readFile(new URL('icon.svg', publicDir));
const png = (size, source = svg) => sharp(source, { density: (72 * size) / 32 }).resize(size, size).png({ compressionLevel: 9 });

// An .ico file is a 22-byte header in front of a PNG.
const small = await png(32).toBuffer();
const header = Buffer.alloc(22);
header.writeUInt16LE(1, 2); // an icon
header.writeUInt16LE(1, 4); // one picture
header.writeUInt8(32, 6);
header.writeUInt8(32, 7);
header.writeUInt16LE(1, 10); // color planes
header.writeUInt16LE(32, 12); // bits a pixel
header.writeUInt32LE(small.length, 14);
header.writeUInt32LE(header.length, 18);
await writeFile(new URL('favicon.ico', publicDir), Buffer.concat([header, small]));

// A phone rounds the corners itself, and shows transparent ones as black.
const square = Buffer.from(svg.toString().replace(' rx="7"', ''));
await png(180, square).toFile(new URL('apple-touch-icon.png', publicDir).pathname);
