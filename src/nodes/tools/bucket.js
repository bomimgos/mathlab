// Paint bucket (F): click inside a FACE of the drawing — a
// region enclosed by lines, with line crossings as corners (see faces.js) — to
// fill it with the chosen color and opacity. Clicking a face that is already
// filled recolors it. The unbounded outer face can't be filled: the click explains
// that instead. Hovering previews the fill on the face a click would fill.
//
// Fills belong to their face: move the nodes and the fill reshapes with it. They
// are exported to TikZ, underneath the lines. Trim removes them (click inside one).

import { faceAt, faceIdentity, fillOnFace } from '../faces.js';

/** A new bucket tool. Each editor has its own, so that a gesture in one never shows in another. */
export function createBucketTool() {
  const state = { hover: null, graph: null, ui: null }; // hover: the cursor's world point

  return {
    id: 'bucket',
    label: 'Paint bucket',
    key: 'f',
    dock: true, // draws on top of the graph
    title: 'Paint bucket: click inside a region enclosed by edges to fill it',
    cursor: 'crosshair',

    pointerDown(ctx, p) {
      const { graph, history, ui } = ctx;
      const face = faceAt(graph, p);
      if (!face) {
        ctx.report('The outside can\'t be filled: click inside a region enclosed by edges');
        return;
      }
      const existing = fillOnFace(graph, face);
      history.run(() => {
        if (existing) graph.updateFill(existing.id, ui.bucket);
        else graph.addFill(faceIdentity(graph, face, p), ui.bucket);
      });
      ctx.requestRedraw();
    },

    pointerMove(ctx, p) {
      state.hover = p;
      state.graph = ctx.graph;
      state.ui = ctx.ui;
      ctx.requestRedraw();
    },

    pointerUp() {},

    pointerLeave(ctx) {
      state.hover = null;
      ctx.requestRedraw();
    },

    cancel(ctx) {
      state.hover = null;
      ctx.requestRedraw();
    },

    // The hovered face is looked up again here: the drawing may have changed under
    // a resting cursor (undo, say), and a stale outline would be misleading.
    overlay() {
      const face = state.hover && faceAt(state.graph, state.hover);
      return face ? { faceHover: face, faceHoverColor: state.ui.bucket.color, faceHoverOpacity: state.ui.bucket.opacity } : null;
    },
  };
}
