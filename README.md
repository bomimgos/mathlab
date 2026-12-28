# MathLab

A mathematics laboratory in the browser. One app with five tabs that share their work:

| Tab | What it does |
| --- | --- |
| 3D | Surfaces with tangent planes, linear transformations, vector calculus, differential geometry, polyhedra, higher dimensions |
| 2D | A graphing calculator: functions, equations, inequalities, points, sliders |
| Nodes | Graphs of nodes and edges, drawn by hand, from a list of well-known ones, or read from a picture |
| Calculator | Algebra, equations, derivatives, integrals and limits with their steps, by clicking or typing |
| LaTeX | A text editor and real pdfTeX, with graphs from the other tabs that stay editable |
| Library | Mac app only: all `.tex` files and PDFs in one folder, to look through, open and export |

## Run it

You need Node 20 or newer. There is nothing to install.

```
npm start        # then open http://localhost:8000
npm test         # tests of the mathematics, the files and the text
npm run bench    # how long a slider step takes
```

Any static file server works as well. Opening `index.html` directly does not, because browsers do not load ES modules from `file://` pages.

## The Mac app

Each run of the [Mac app workflow](https://github.com/bomimgos/mathlab/actions/workflows/mac-app.yml) keeps a disk image for Macs with an Apple chip (M1 or newer). Open it and drag MathLab to Applications. The app is not registered with Apple, so the first start needs System Settings, Privacy & Security, **Open Anyway**.

To run or build it yourself:

```
npm install
npm run app         # start it from the sources
npm run app:build   # make dist/MathLab-….dmg, on a Mac
npm run app:test    # use the app from start to end, in a folder of its own
```

The library is an ordinary folder, `Documents/MathLab` unless you choose another. A document is a folder with a `.tex` file of the same name, its PDF, and its graphs as files, so any LaTeX program can compile it. The hidden `.graphs.json` keeps the graphs editable. You can also rename, move or add files in Finder. The app saves while you write and never writes over a change that another program made.

`desktop/` holds the window, the menu bar and the files on the disk (`files.js`). `src/library/desk.js` connects the LaTeX tab to them.

## Use it

- **One** shows one tab. **Split** shows two side by side; drag the line between them.
- The handle at the edge of a side panel (or `[` and `]`) minimises it and brings it back. In a split the left handle does this for both panels.
- **Alt 1** to **Alt 5** (⌥1 to ⌥5 on a Mac) open the five tabs in the order above, also while you type. In a split they change the active half.
- **Insert in LaTeX** in the 3D, 2D and Nodes tabs puts what you see into the text, below the last graph. Choose a graph in the left panel of the LaTeX tab to change its width, view, objects and colours. Your changes show with the next Compile (Ctrl Enter).
- In the LaTeX tab, click the arrow beside a line number to minimise a section, formula, figure or the preamble. The Fold menu does it for all of them.
- In the calculator, type `x^2 = 5x - 6`, `d/dx sin(x)/x`, `int x*cos(x) dx` or `lim x->0 of sin(x)/x`, or pick what to do and click the keys. Answers can be plotted in 2D or put into the text.
- In the 2D tab, type `y = x^2`, `f(x) = sin(x)`, `x^2 + y^2 = 4`, `y > 2x` or `(1, 2)`.
- In the Nodes tab, N adds nodes, L draws edges, V selects and T cuts. Paste a picture of a graph to get nodes and edges from it.

In the 3D tab:

- Type a formula such as `(R + a*cos(v))*cos(u)`. Multiplication signs are optional in `2u` or `3sin(v)`.
- Any unknown name can become a parameter with a slider.
- Drag the white dot to slide a tangent plane along its surface.
- Select a surface to read its derivatives as formulas.
- Drag the tips of a matrix's three arrows to change its columns.
- Drag the white dot of a drop to see how a vector field stretches and spins it.
- Add a flux object to measure a field through any surface, and compare it with the theorem beside it.
- Add a curvature map to colour any surface by its curvature and compare the total with the Gauss–Bonnet theorem.
- Add geodesics to follow the straightest curves on a surface. Drag the white dot to move their start and the arrow to turn them.
- Type your own graph as a list of edges, such as `a-b, b-c: 2.5`, where the number is an optional length.
- Add a graph algorithm to any graph or polyhedron, step through it with a slider, and drag its start and goal.
- Add a paper model to unfold a polyhedron, or cut its corners off until its dual is left.
- Add a polytope in up to seven dimensions. Select it and drag it to turn it through the fourth dimension; drag beside it to orbit.
- Add a slice to see what a four-dimensional shape looks like as it passes through our space.
- Add a surface in 4D, given by four formulas. Its colour is the coordinate that the shadow hides.
- Add a transformed surface to see what a matrix does to any surface.
- The left side lists the objects and what can be read off from the selected one. The right side holds everything that can be changed.
- Press A for the Appearance window: colour sets, gradients, surfaces coloured by height, backgrounds and light. The browser remembers your choice.
- Drag to orbit, Shift-drag or right-drag to pan, scroll to zoom at the pointer.
- Ctrl K (⌘K on a Mac) searches every command.

Formulas know `sin cos tan asin acos atan sinh cosh tanh exp log ln sqrt abs`, and the constants `pi`, `tau` and `e`.

## How it is organised

| Folder | Responsibility | May import |
| --- | --- | --- |
| `src/math` | Parser, curves in the plane, exact derivatives, derivative formulas, surfaces, matrices, fields, flux, flow lines, curvature, geodesics, hulls, polyhedra, graphs, polytopes, shadows of surfaces in 4D | nothing |
| `src/core` | Document, undo, dependency graph, files, the choices of the Appearance window (`looks.js`) | `math` |
| `src/plane` | Drawing the 2D plane, on the screen and as PDF | `core`, `math` |
| `src/nodes` | Graphs of nodes and edges: model, tools, drawing, layout, TikZ, reading pictures | `core`, `math`, `ui` |
| `src/algebra` | SymPy in a worker (`solver.py`), and what a typed problem means | `core`, `math` |
| `src/latex` | Text editor, compiler, page, and the graphs of a text | all except `tools` |
| `src/library` | The open document of the library: saving, conflicts, what to list | `core` |
| `src/render` | Camera, grid, picking, drawing on demand | `core`, Three.js |
| `src/ui` | Panels, menus, commands | `core`, `math` |
| `src/modules` | One folder per subject | all except `ui` and other modules |
| `src/tools` | One file per tab, with its panels and commands | all except other tools |
| `src/main.js` | Connects everything | all |

## Add a module

1. Create `src/modules/<subject>/index.js` that exports `install({ registry, addExamples })`.
2. Register one or more object types. `src/core/registry.js` documents every field. `compute` must be pure, and throws an `Error` with a readable message when there is no answer.
3. Optionally give a type a `createView`. `src/render/scene-sync.js` documents what a view provides.
4. Add the module to the list in `src/main.js`.

The inspector, undo, saving, the Add menu and command search need no further work.

## Put it on a website

Any static file server can serve this folder as it is. Some hosts refuse compressed files; `node tools/hosted.js <empty folder>` makes a copy without any, 150 MB instead of 60 MB.

## Third-party code

Everything is in the repository, so the app needs no network. The larger parts load when their tab is first used.

`vendor/tex` holds pdfTeX as WebAssembly and the LaTeX files it needs, 37 MB. Its README lists the licences and how it was made.

`vendor/pyodide` holds Python as WebAssembly with SymPy, 22 MB (MPL 2.0 and BSD). `vendor/codemirror` holds the text editor (MIT) and `vendor/pdfjs` shows the compiled page (Apache 2.0).

`src/nodes/fontdata.js` holds the letters used for reading pictures: Latin Modern (GUST Font License), Liberation (SIL Open Font License) and DejaVu (Bitstream Vera licence).

`vendor/three` holds an unmodified copy of Three.js 0.187.0 (MIT licence).

`vendor/inter` holds the Inter 4.1 typeface (SIL Open Font License), reduced to Latin, Greek and Cyrillic letters and mathematical symbols.
