// Packs a trimmed TeX tree into the one file the LaTeX tab downloads.
//
//   node tools/tex/pack.js <tree> <busytex.wasm> <busytex.js> vendor/tex
//
// Layout before compression: a 4-byte little-endian length, a JSON index
// [[path, size], ...], then the bytes of every file in the same order.
// vendor/tex/README.md says where the files come from.
import { readFileSync, writeFileSync, readdirSync, copyFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, dirname, basename } from 'node:path';

const [, , tree, wasm, glue, out] = process.argv;
if (!out) throw new Error('usage: node tools/tex/pack.js <tree> <busytex.wasm> <busytex.js> <out>');

const files = [];
(function walk(dir, prefix) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) walk(join(dir, entry.name), path);
    else if (path !== 'ls-R') files.push({ path, data: readFileSync(join(dir, entry.name)) });
  }
})(tree, '');
files.sort((a, b) => (a.path < b.path ? -1 : 1));

// TeX looks names up in this list instead of searching thousands of folders.
const folders = new Map();
for (const { path } of files) {
  const dir = dirname(path);
  if (!folders.has(dir)) folders.set(dir, []);
  folders.get(dir).push(basename(path));
}
let listing = '% ls-R -- filename database for kpathsea; do not change this line.\n';
for (const [dir, names] of folders) listing += `\n./${dir}:\n${names.join('\n')}\n`;
files.push({ path: 'ls-R', data: Buffer.from(listing) });

const index = Buffer.from(JSON.stringify(files.map(({ path, data }) => [path, data.length])));
const head = Buffer.alloc(4);
head.writeUInt32LE(index.length);
const pack = gzipSync(Buffer.concat([head, index, ...files.map((file) => file.data)]), { level: 9 });
const engine = gzipSync(readFileSync(wasm), { level: 9 });
writeFileSync(join(out, 'texmf.bin'), pack);
writeFileSync(join(out, 'busytex.bin'), engine);
copyFileSync(glue, join(out, 'busytex.js'));
console.log(`${files.length} files, ${(pack.length / 2 ** 20).toFixed(1)} MB; engine ${(engine.length / 2 ** 20).toFixed(1)} MB`);
