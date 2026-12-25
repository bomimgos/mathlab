/**
 * The z = 0 grid, the axes and their tick labels.
 *
 * The grid is a single rectangle. Its lines are computed per pixel: fwidth tells how much of the plane
 * one pixel covers, which gives lines of constant width with smooth edges and lets them fade out before
 * they become too dense to draw honestly.
 */
import { BufferAttribute, BufferGeometry, DoubleSide, Group, LineBasicMaterial, LineSegments, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { TextSprite } from './shapes.js';

const AXES = [['x', '#e0645c'], ['y', '#6cb36a'], ['z', '#5f93e6']];
const TICKS = 3; // labelled ticks on each side of the origin; the axis name follows the last one
const EXTENT = 40; // grid cells from the centre to the edge, where the grid has faded out

const vertexShader = /* glsl */ `
  varying vec2 plane;
  void main() {
    plane = (modelMatrix * vec4(position, 1.0)).xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const fragmentShader = /* glsl */ `
  uniform float spacing;
  uniform float extent;
  uniform vec2 centre;
  varying vec2 plane;
  float lines(float size) {
    vec2 cell = plane / size;
    vec2 width = fwidth(cell);
    vec2 edge = 1.0 - min(abs(fract(cell - 0.5) - 0.5) / width, 1.0);
    edge *= 1.0 - smoothstep(0.25, 0.7, width);
    return max(edge.x, edge.y);
  }
  void main() {
    float fade = 1.0 - smoothstep(0.25, 1.0, length(plane - centre) / extent);
    float alpha = max(lines(spacing) * 0.13, lines(spacing * 5.0) * 0.26) * fade;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(vec3(0.78, 0.82, 0.88), alpha);
  }`;

/** The largest of 1, 2, 5, 10, 20, 50, ... that does not exceed x. */
export function niceStep(x) {
  const power = 10 ** Math.floor(Math.log10(x));
  const digit = x / power;
  return power * (digit >= 5 ? 5 : digit >= 2 ? 2 : 1);
}

export class Grid extends Group {
  #spacing = 0;
  #ticks = new Group();

  constructor() {
    super();
    this.plane = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
      vertexShader, fragmentShader, transparent: true, depthWrite: false, side: DoubleSide,
      uniforms: { spacing: { value: 1 }, extent: { value: 1 }, centre: { value: new Vector3() } },
    }));
    this.plane.renderOrder = -1;
    this.axes = AXES.map(([, color], axis) => {
      const ends = new Float32Array(6);
      ends[axis] = -1; ends[3 + axis] = 1;
      const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(ends, 3));
      return new LineSegments(geometry, new LineBasicMaterial({ color, transparent: true, opacity: 0.75 }));
    });
    this.add(this.plane, ...this.axes, this.#ticks);
  }

  /** Match the grid to the current zoom. Tick texts are rebuilt only when the spacing changes. */
  frame(rig) {
    const target = rig.state.target;
    const spacing = niceStep(rig.pixelSize(target) * 60);
    const extent = spacing * EXTENT;
    const { uniforms } = this.plane.material;
    uniforms.spacing.value = spacing;
    uniforms.extent.value = extent;
    uniforms.centre.value.copy(target);
    this.plane.position.set(target.x, target.y, 0);
    this.plane.scale.setScalar(extent);
    const reach = extent / 2 + target.length();
    for (const axis of this.axes) axis.scale.setScalar(reach);
    if (spacing !== this.#spacing) this.#label(spacing);
    const pixelSize = (point) => rig.pixelSize(point);
    for (const tick of this.#ticks.children) tick.frame(pixelSize);
  }

  #label(spacing) {
    this.#spacing = spacing;
    for (const tick of this.#ticks.children) tick.dispose();
    this.#ticks.clear();
    const step = spacing * 2;
    AXES.forEach(([name, color], axis) => {
      for (let i = -TICKS; i <= TICKS + 1; i++) {
        if (i === 0) continue;
        const isName = i > TICKS;
        const text = isName ? name : String(Number((i * step).toPrecision(6))).replace('-', '−');
        const tick = new TextSprite(text, {
          font: isName ? 'italic 18px "STIX Two Text", "Cambria Math", Cambria, "Times New Roman", serif' : '11px system-ui, sans-serif',
          color: isName ? color : '#9aa1aa', offset: axis === 2 ? [-14, 0] : [0, 12],
        });
        tick.position.setComponent(axis, i * step);
        this.#ticks.add(tick);
      }
    });
  }
}
