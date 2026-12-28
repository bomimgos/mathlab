/**
 * Runs SymPy, a computer algebra system written in Python, away from the page. A hard integral can take long, and here
 * it can be stopped at any time by ending the worker.
 */
import { loadPyodide } from '../../vendor/pyodide/pyodide.mjs';
import { download, readJsonPack, response } from '../core/packs.js';
import { zip } from '../core/zip.js';

const LIBRARY = '/lib/algebra';
const FOLDER = new URL('../../vendor/pyodide/', import.meta.url);

/** Python wants its own library as one ZIP file. */
async function standardLibrary(name) {
  const url = new URL(name, FOLDER).href;
  if (!name.endsWith('.json')) return url;
  return URL.createObjectURL(new Blob([zip(readJsonPack(await download(url)))]));
}

function addFile(FS, path, data) {
  FS.mkdirTree(path.slice(0, path.lastIndexOf('/')));
  FS.writeFile(path, data);
}

async function start() {
  const { python: standard, library, solver } = await (await response(new URL('files.json', FOLDER))).json();
  const [python, code, ...packs] = await Promise.all([
    standardLibrary(standard).then((stdLibURL) => loadPyodide({ stdLibURL })),
    ...[solver, ...library].map(async (name) => (await response(new URL(name, FOLDER))).arrayBuffer()),
  ]);
  packs.forEach((pack, i) => {
    if (library[i].endsWith('.json')) for (const [path, data] of readJsonPack(pack)) addFile(python.FS, `${LIBRARY}/${path}`, data);
    else python.unpackArchive(pack, 'zip', { extractDir: LIBRARY });
  });
  addFile(python.FS, `${LIBRARY}/solver.py`, new Uint8Array(code));
  python.runPython(`import sys; sys.path.insert(0, '${LIBRARY}')`);
  return python.pyimport('solver').run;
}

const engine = start();
engine.then(() => self.postMessage({ type: 'ready' }), (error) => self.postMessage({ type: 'broken', message: error.message }));

self.onmessage = async ({ data: { id, problem } }) => {
  const run = await engine;
  self.postMessage({ type: 'answer', id, result: JSON.parse(run(JSON.stringify(problem))) });
};
