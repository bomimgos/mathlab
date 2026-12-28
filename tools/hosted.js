// Makes a copy of the app for hosts that serve web pages but no compressed files.
//
//   node tools/hosted.js <empty folder>
//
// The engines' packed files become WebAssembly and JSON, in parts of at most
// PART bytes. src/core/packs.js reads both forms.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { readBinaryPack } from '../src/core/packs.js';
import { unzip } from './unzip.js';

const PART = 20_000_000;
const root = new URL('..', import.meta.url).pathname;
const out = process.argv[2];
if (!out) throw new Error('usage: node tools/hosted.js <empty folder>');
if (existsSync(out) && readdirSync(out).length) throw new Error(`${out} is not empty.`);
mkdirSync(out, { recursive: true });
for (const name of ['index.html', 'styles.css', 'src', 'vendor']) cpSync(join(root, name), join(out, name), { recursive: true });

const strict = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
function content(data) {
  try { return strict.decode(data); } catch { return { base64: Buffer.from(data).toString('base64') }; }
}

/** Writes [path, bytes] pairs as `<name>-1.json`, `<name>-2.json`, … and returns those names. */
function writeParts(folder, name, files) {
  const names = [];
  let lines = [];
  let size = 0;
  const finish = () => {
    names.push(`${name}-${names.length + 1}.json`);
    writeFileSync(join(folder, names.at(-1)), `{\n${lines.join(',\n')}\n}\n`);
    lines = [];
    size = 0;
  };
  for (const [path, data] of files) {
    const line = `${JSON.stringify(path)}: ${JSON.stringify(content(data))}`;
    if (lines.length && size + line.length > PART) finish();
    lines.push(line);
    size += line.length;
  }
  finish();
  return names;
}

const tex = join(out, 'vendor/tex');
const plain = (name) => gunzipSync(readFileSync(join(tex, name)));
writeFileSync(join(tex, 'busytex.wasm'), plain('busytex.bin'));
const pack = plain('texmf.bin');
const tree = writeParts(tex, 'texmf', readBinaryPack(pack.buffer.slice(pack.byteOffset, pack.byteOffset + pack.length)));
const bytes = ['busytex.wasm', ...tree].reduce((sum, name) => sum + statSync(join(tex, name)).size, 0);
writeFileSync(join(tex, 'files.json'), JSON.stringify({ bytes, program: 'busytex.wasm', tree }));
for (const name of ['busytex.bin', 'texmf.bin']) rmSync(join(tex, name));

const python = join(out, 'vendor/pyodide');
const [standard] = writeParts(python, 'stdlib', unzip(readFileSync(join(python, 'python_stdlib.zip'))));
const library = writeParts(python, 'sympy', unzip(readFileSync(join(python, 'sympy.bin'))));
renameSync(join(out, 'src/algebra/solver.py'), join(python, 'solver.txt'));
writeFileSync(join(python, 'files.json'), JSON.stringify({ python: standard, library, solver: 'solver.txt' }));
for (const name of ['python_stdlib.zip', 'sympy.bin']) rmSync(join(python, name));

// Only for a PDF that leaves its Symbol font out, which pdfTeX never does.
rmSync(join(out, 'vendor/pdfjs/standard_fonts/FoxitSymbol.pfb'));

// These hosts go by the ending of a name, and licences are often written without one.
(function name(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) name(path);
    else if (/^LICENSE[A-Z._]*$/.test(entry.name)) renameSync(path, `${path}.txt`);
  }
})(join(out, 'vendor'));
