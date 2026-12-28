// Highlighter (H): drag to draw freehand ink over the drawing;
// a click leaves a dot. Its color, thickness and opacity come from the
// right panel (ui.pen). Ink is part of the drawing — one undo step per stroke, the
// Eraser removes it, Clear canvas clears it — but it is decoration only: the TikZ
// export never includes it.
//
// While drawing, the renderer shows the stroke so far (overlay().inkPreview),
// looking exactly like a finished one; on release it becomes a mark in the model.
// Points closer than theme.marker.minSamplePx (screen px) to the last one are
// skipped, so slow careful strokes don't pile up thousands of points.

import { theme } from '../theme.js';

/** A new marker tool. Each editor has its own, so that a gesture in one never shows in another. */
export function createMarkerTool() {
  const state = { active: false, points: [], style: null };

  return {
    id: 'pen',
    label: 'Highlighter',
    key: 'h',
    dock: true, // draws on top of the graph
    title: 'Highlighter: ink on top of the graph. It is not printed',
    cursor: 'crosshair',

    pointerDown(ctx, p) {
      state.active = true;
      state.points = [{ x: p.x, y: p.y }];
      state.style = { kind: 'pen', ...ctx.ui.pen }; // fixed for the whole stroke
      ctx.requestRedraw();
    },

    pointerMove(ctx, p) {
      if (!state.active) return;
      const last = state.points[state.points.length - 1];
      if (Math.hypot(p.x - last.x, p.y - last.y) * ctx.view.scale < theme.marker.minSamplePx) return;
      state.points.push({ x: p.x, y: p.y });
      ctx.requestRedraw();
    },

    pointerUp({ graph, history, requestRedraw }) {
      if (!state.active) return;
      const { points, style } = state;
      state.active = false;
      state.points = [];
      history.run(() => graph.addMark(points, style)); // one stroke = one undo step
      requestRedraw();
    },

    // Escape, or another tool picked: the half-drawn stroke is thrown away.
    cancel({ requestRedraw }) {
      state.active = false;
      state.points = [];
      requestRedraw();
    },

    overlay() {
      return state.active ? { inkPreview: { ...state.style, points: state.points } } : null;
    },
  };
}
