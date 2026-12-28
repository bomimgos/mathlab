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

function report(stage, done = null) {
  self.postMessage({ type: 'progress', stage, done });
}

async function load(base) {
  const { response, download, readJsonPack, readBinaryPack } = await import('../core/packs.js');
  const { bytes, program, tree } = await (await response(`${base}files.json`)).json();
  let received = 0;
  const watch = (count) => { received += count; report('download', Math.min(1, received / bytes)); };
  importScripts(`${base}busytex.js`);
  const [wasm, ...packs] = await Promise.all([program, ...tree].map((name) => download(base + name, watch)));
  report('start');
  const files = packs.flatMap((pack, i) => (tree[i].endsWith('.json') ? readJsonPack(pack) : readBinaryPack(pack)));
  return { code: await WebAssembly.compile(wasm), files };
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
      engine ??= load(data.base);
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
