# MathLab

An interactive 3D laboratory for university mathematics. You type mathematics, see it at once, grab it, and read exact quantities from it.

Six modules are built: parametric surfaces with tangent planes, linear transformations, vector calculus, differential geometry, graphs with polyhedra, and higher dimensions.

## Run it

You need Node 20 or newer. There is nothing to install.

```
npm start        # then open http://localhost:8000
npm test         # mathematical and document tests
npm run bench    # how long a slider step takes
```

Any static file server works as well. Opening `index.html` directly does not, because browsers do not load ES modules from `file://` pages.

## Use it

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
| `src/math` | Parser, exact derivatives, derivative formulas, surfaces, matrices, fields, flux, flow lines, curvature, geodesics, hulls, polyhedra, graphs, polytopes, shadows of surfaces in 4D | nothing |
| `src/core` | Document, undo, dependency graph, files, the choices of the Appearance window (`looks.js`) | `math` |
| `src/render` | Camera, grid, picking, drawing on demand | `core`, Three.js |
| `src/ui` | Panels, menus, commands | `core`, `math` |
| `src/modules` | One folder per subject | all except `ui` and other modules |
| `src/main.js` | Connects everything | all |

## Add a module

1. Create `src/modules/<subject>/index.js` that exports `install({ registry, addExamples })`.
2. Register one or more object types. `src/core/registry.js` documents every field. `compute` must be pure, and throws an `Error` with a readable message when there is no answer.
3. Optionally give a type a `createView`. `src/render/scene-sync.js` documents what a view provides.
4. Add the module to the list in `src/main.js`.

The inspector, undo, saving, the Add menu and command search need no further work.

## Third-party code

`vendor/three` holds an unmodified copy of Three.js 0.187.0 (MIT licence).

`vendor/inter` holds the Inter 4.1 typeface (SIL Open Font License), reduced to Latin, Greek and Cyrillic letters and mathematical symbols.
