// Runs real pdfLaTeX (compiled to WebAssembly) away from the page, so that a
// long document never freezes the interface. This is a classic worker because
// the engine's own loader is a classic script.
//
// Each pass gets a fresh copy of the engine: TeX was written to run once and
// exit, and its memory is not left in a state that a second run can use. The
// compiled code itself is kept, so a fresh copy costs milliseconds.
/* global importScripts, busytex */

const HOME = '/work';
const TREE = '/tex';
const FORMAT = `${TREE}/fmt/pdflatex.fmt`;
const MAX_PASSES = 4;
// Loading a font encoding switches LaTeX to fonts that exist only as pixels at
// one size. Latin Modern is the same design as outlines, so use that instead.
const START = '\\AddToHook{package/fontenc/after}{\\RequirePackage{lmodern}}\\input{main.tex}';
// Files that carry page numbers and references from one pass to the next.
const CARRIED = ['aux', 'toc', 'out', 'lof', 'lot', 'thm'];

let engine;   // Promise<{ code: WebAssembly.Module, files: [path, bytes][] }>
let expected = 0;
let received = 0;

function report(stage, done = null) {
  self.postMessage({ type: 'progress', stage, done });
}

async function download(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load the LaTeX engine (${response.status}).`);
  const watched = new TransformStream({
    transform(chunk, controller) {
      received += chunk.length;
      report('download', expected ? Math.min(1, received / expected) : null);
      controller.enqueue(chunk);
    },
  });
  const plain = response.body.pipeThrough(watched).pipeThrough(new DecompressionStream('gzip'));
  return new Response(plain).arrayBuffer();
}

function unpack(buffer) {
  const size = new DataView(buffer).getUint32(0, true);
  const index = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
  let at = 4 + size;
  return index.map(([path, length]) => {
    const file = [path, new Uint8Array(buffer, at, length)];
    at += length;
    return file;
  });
}

async function load(base, bytes) {
  expected = bytes;
  importScripts(`${base}busytex.js`);
  const [wasm, pack] = await Promise.all([download(`${base}busytex.bin`), download(`${base}texmf.bin`)]);
  report('start');
  return { code: await WebAssembly.compile(wasm), files: unpack(pack) };
}

function makeFolders(FS, path, made) {
  const cut = path.lastIndexOf('/');
  if (cut <= 0) return;
  const folder = path.slice(0, cut);
  if (made.has(folder)) return;
  makeFolders(FS, folder, made);
  FS.mkdir(folder);
  made.add(folder);
}

async function runOnce({ code, files }, project) {
  const said = []; // what TeX prints, for the times it stops before it has a log
  const module = {
    thisProgram: '/bin/busytex',
    noInitialRun: true,
    print(line) { said.push(line); },
    printErr(line) { said.push(line); },
    instantiateWasm(imports, done) {
      WebAssembly.instantiate(code, imports).then(done);
      return {};
    },
    preRun: [() => {
      const { FS, ENV } = module;
      Object.assign(ENV, { TEXMF: `!!${TREE}`, TEXMFDBS: `!!${TREE}`, TEXMFCNF: `${TREE}/web2c`, TEXMFVAR: '/tmp', TEXMFLOG: '/tmp/texmf.log' });
      // TeX works out where it lives from its own program file, so give it one.
      FS.mkdir('/bin');
      FS.writeFile('/bin/busytex', '');
      const made = new Set(['/bin']);
      for (const [path, data] of files) {
        const full = `${TREE}/${path}`;
        makeFolders(FS, full, made);
        FS.writeFile(full, data, { canOwn: true });
      }
      for (const [name, data] of project) {
        const full = `${HOME}/${name}`;
        makeFolders(FS, full, made);
        FS.writeFile(full, data);
      }
      FS.chdir(HOME);
    }],
  };
  const { FS, callMain } = await busytex(module);
  const status = callMain(['pdflatex', '--no-shell-escape', '--interaction=nonstopmode', '--file-line-error', '--jobname=main', '--fmt', FORMAT, START]);
  const read = (name, options) => (FS.analyzePath(`${HOME}/${name}`).exists ? FS.readFile(`${HOME}/${name}`, options) : null);
  const carried = {};
  for (const ending of CARRIED) {
    const text = read(`main.${ending}`, { encoding: 'utf8' });
    if (text !== null) carried[`main.${ending}`] = text;
  }
  return { status, pdf: read('main.pdf'), log: new TextDecoder().decode(read('main.log') ?? new Uint8Array()) || said.join('\n'), carried };
}

async function compile({ files }) {
  const ready = await engine;
  const project = new Map(files);
  let result;
  for (let pass = 1; pass <= MAX_PASSES; pass++) {
    report('typeset', pass);
    result = await runOnce(ready, project);
    const settled = Object.entries(result.carried).every(([name, text]) => project.get(name) === text);
    for (const [name, text] of Object.entries(result.carried)) project.set(name, text);
    // Only another pass can put right page numbers that have just moved.
    const empty = pass === 1 && Object.entries(result.carried).every(([name, text]) => name === 'main.aux' && !/\\(newlabel|@writefile|citation|bibcite)/.test(text));
    if (settled || empty || !result.pdf) break;
  }
  return result;
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') {
      engine ??= load(data.base, data.bytes);
      await engine;
      self.postMessage({ type: 'ready' });
    } else if (data.type === 'compile') {
      const { pdf, log, status } = await compile(data);
      self.postMessage({ type: 'done', id: data.id, pdf, log, status }, pdf ? [pdf.buffer] : []);
    }
  } catch (error) {
    self.postMessage({ type: 'failed', id: data.id ?? null, message: String(error?.message ?? error) });
  }
};
