/**
 * Runs SymPy, a computer algebra system written in Python, away from the page. A hard integral can take long, and here
 * it can be stopped at any time by ending the worker.
 */
import { loadPyodide } from '../../vendor/pyodide/pyodide.mjs';

const LIBRARY = '/lib/algebra';

async function bytes(path) {
  const response = await fetch(new URL(path, import.meta.url));
  if (!response.ok) throw new Error(`The algebra engine could not be loaded (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

async function start() {
  const [python, library, solver] = await Promise.all([loadPyodide(), bytes('../../vendor/pyodide/sympy.bin'), bytes('./solver.py')]);
  python.unpackArchive(library, 'zip', { extractDir: LIBRARY });
  python.FS.writeFile(`${LIBRARY}/solver.py`, solver);
  python.runPython(`import sys; sys.path.insert(0, '${LIBRARY}')`);
  return python.pyimport('solver').run;
}

const engine = start();
engine.then(() => self.postMessage({ type: 'ready' }), (error) => self.postMessage({ type: 'broken', message: error.message }));

self.onmessage = async ({ data: { id, problem } }) => {
  const run = await engine;
  self.postMessage({ type: 'answer', id, result: JSON.parse(run(JSON.stringify(problem))) });
};
