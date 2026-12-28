// Packs SymPy for the calculator: without its tests, and
// already translated for the Python inside Pyodide, which saves that work at every start.
//
//   node tools/pack-sympy.mjs <mpmath.whl> <sympy.whl> vendor/pyodide
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPyodide } from '../vendor/pyodide/pyodide.mjs';

const [, , mpmath, sympy, out] = process.argv;
if (!out) throw new Error('usage: node tools/pack-sympy.mjs <mpmath.whl> <sympy.whl> <out>');
const python = await loadPyodide();
for (const wheel of [mpmath, sympy]) python.unpackArchive(new Uint8Array(readFileSync(wheel)), 'zip', { extractDir: '/pack' });
const count = python.runPython(`
import os, py_compile, zipfile, shutil
skip = {'tests', 'benchmarks', '__pycache__'}
for root, folders, files in os.walk('/pack'):
    for name in [f for f in folders if f in skip]:
        shutil.rmtree(os.path.join(root, name))
    folders[:] = [f for f in folders if f not in skip]
n = 0
with zipfile.ZipFile('/sympy.zip', 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as pack:
    for root, folders, files in os.walk('/pack'):
        for name in files:
            path = os.path.join(root, name)
            inside = os.path.relpath(path, '/pack')
            if name.endswith('.py'):
                made = py_compile.compile(path, cfile='/tmp/one.pyc', dfile=inside, optimize=0, invalidation_mode=py_compile.PycInvalidationMode.UNCHECKED_HASH, doraise=True)
                pack.write(made, inside + 'c')
                n += 1
            elif 'LICENSE' in name or name.endswith(('METADATA', '.lark')):
                pack.write(path, inside)
n`);
const pack = python.FS.readFile('/sympy.zip');
writeFileSync(join(out, 'sympy.bin'), pack);
console.log(`${count} modules, ${(pack.length / 2 ** 20).toFixed(1)} MB`);
