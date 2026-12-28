# Python and SymPy in the browser

The calculator's algebra. Loaded the first time the Calculator tab opens, about 22 MB.

- `pyodide.*` and `python_stdlib.zip`: [Pyodide](https://pyodide.org) 314.0.8, CPython compiled to WebAssembly. Mozilla Public License 2.0; Python itself is under the PSF licence.
- `pyodide-lock.json`: the list of extra packages, emptied, because nothing is loaded from a server.
- `sympy.bin`: a ZIP archive with [SymPy](https://www.sympy.org) 1.14.0 and [mpmath](https://mpmath.org) 1.3.0 without their tests, translated ahead of time by `tools/pack-sympy.mjs`. Both are under the BSD licence, and their licence files are inside.
