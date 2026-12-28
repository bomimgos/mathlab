/**
 * The colours of a drawing on the background it lies on. Nodes and edges start out black and white, as on paper, and
 * are stored that way. On a dark background those neutral colours change places, so that a graph can be read there
 * and is still printed in black. Colours that a person chose are never changed.
 */
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/**
 * @param {{bottom: string, line: string, text: string, grid: number, bright: boolean}} environment see core/looks.js
 * @param {{grid?: boolean}} [options]
 */
export function lookOn(environment, { grid = true } = {}) {
  const { bright, bottom: ground, line } = environment;
  const ink = bright ? '#222222' : '#e4e6e9';
  const shown = new Map(bright ? [['#ffffff', environment.print ? '#ffffff' : ground]] : [['#222222', ink], ['#000000', '#ffffff'], ['#ffffff', ground]]);
  const stored = new Map([...shown].map(([from, to]) => [to, from]));
  return {
    ground, ink, grid, bright,
    dots: `rgb(${rgb(line).join(' ')} / ${Math.min(0.6, 0.3 * (environment.grid ?? 1))})`,
    /** The colour on the screen for a colour of the graph. */
    paint: (color) => shown.get(color) ?? color,
    /** The way back, for a colour that was picked on the screen. */
    store: (color) => stored.get(color) ?? color,
    /** Letters on a filled node. `usual` is what they are on paper. */
    textOn: (fill, usual) => (shown.has(fill) ? shown.get(usual) ?? usual : usual),
  };
}
