/** The look of surfaces, and the view of any value of kind 'surface', whichever module produced it. */
import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial, Vector2 } from 'three';
import { refineRayHit, tessellate } from '../math/surface.js';
import { roughBounds } from './bounds.js';
import { paintSigned, percentile } from './colors.js';

const LINES = 16; // parameter lines across the domain in each direction

/*
 * Lighting is fixed to the camera, so shape stays readable from every side. The far side of the surface,
 * where the normal r_u x r_v points away, is drawn greyer: that makes orientation visible, and shows at a
 * glance that a Moebius strip has none.
 */
const vertexShader = /* glsl */ `
  uniform vec2 low;
  uniform vec2 span;
  attribute vec3 paint;
  varying vec3 surfaceNormal;
  varying vec3 toCamera;
  varying vec2 cell;
  varying vec3 painted;
  void main() {
    painted = paint;
    vec4 place = modelViewMatrix * vec4(position, 1.0);
    surfaceNormal = normalMatrix * normal;
    toCamera = isOrthographic ? vec3(0.0, 0.0, 1.0) : -place.xyz;
    cell = (uv - low) / span * ${LINES.toFixed(1)};
    gl_Position = projectionMatrix * place;
  }`;
const fragmentShader = /* glsl */ `
  uniform vec3 color;
  uniform float opacity;
  uniform float lines;
  uniform float selected;
  varying vec3 surfaceNormal;
  varying vec3 toCamera;
  varying vec2 cell;
  varying vec3 painted;
  uniform float usePaint;
  void main() {
    vec3 view = normalize(toCamera);
    vec3 normal = normalize(surfaceNormal) * (gl_FrontFacing ? 1.0 : -1.0);
    vec3 grey = vec3(dot(color, vec3(0.2126, 0.7152, 0.0722)));
    vec3 base = gl_FrontFacing ? color : mix(color, grey, 0.6) * 0.8;

    base = mix(base, painted, usePaint); // the same on both sides, because it shows data

    vec3 light = normalize(vec3(0.35, 0.55, 1.0));
    float diffuse = max(dot(normal, light), 0.0);
    float fill = max(dot(normal, normalize(vec3(-0.6, -0.4, 0.5))), 0.0);
    float shine = pow(max(dot(normal, normalize(light + view)), 0.0), 48.0);
    vec3 shaded = base * (0.16 + 0.85 * diffuse + 0.18 * fill) + 0.12 * shine;

    vec2 width = max(fwidth(cell), 1e-6);
    vec2 edge = 1.0 - min(abs(fract(cell - 0.5) - 0.5) / (width * 1.1), 1.0);
    edge *= 1.0 - smoothstep(0.2, 0.6, width);
    shaded = mix(shaded, shaded * 0.35, max(edge.x, edge.y) * 0.75 * lines);

    float rim = pow(1.0 - abs(dot(normal, view)), 3.0);
    shaded += selected * rim * vec3(0.45, 0.62, 0.9);
    gl_FragColor = vec4(shaded, opacity);
    #include <colorspace_fragment>
  }`;

/** @returns {ShaderMaterial} set `usePaint` to 1 to take colours from a `paint` attribute */
export function surfaceMaterial() {
  return new ShaderMaterial({
    vertexShader, fragmentShader, side: DoubleSide,
    // Push the surface back very slightly, so that lines and planes touching it are not lost in it.
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    uniforms: {
      color: { value: new Color() }, opacity: { value: 1 }, lines: { value: 1 }, selected: { value: 0 }, usePaint: { value: 0 },
      low: { value: new Vector2() }, span: { value: new Vector2(1, 1) },
    },
  });
}

/** Apply the settings from surface-props.js. */
export function styleSurface(material, { color, opacity, lines }, selected) {
  const { uniforms } = material;
  if (color) uniforms.color.value.set(color);
  uniforms.opacity.value = opacity;
  uniforms.lines.value = lines ? 1 : 0;
  uniforms.selected.value = selected ? 1 : 0;
  const transparent = opacity < 1;
  if (material.transparent !== transparent) {
    material.transparent = transparent;
    material.depthWrite = !transparent;
    material.needsUpdate = true;
  }
}

export function createSurfaceView() {
  const material = surfaceMaterial();
  const geometry = new BufferGeometry();
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false; // avoids recomputing bounds on every slider step
  let surface = null;
  let resolution = 0;

  function rebuild() {
    const data = tessellate(surface, resolution, resolution);
    const attributes = { position: [data.positions, 3], normal: [data.normals, 3], uv: [data.parameters, 2] };
    const { hidden } = data;
    if (hidden) attributes.paint = [paintSigned(hidden, percentile(hidden.map(Math.abs), 0.98) || 1), 3];
    material.uniforms.usePaint.value = hidden ? 1 : 0;
    const sameLayout = geometry.index?.array === data.indices && geometry.attributes.position?.array.length === data.positions.length;
    if (sameLayout) {
      // Same grid: overwrite the existing GPU buffers and leave the triangle list alone.
      for (const [name, [array]] of Object.entries(attributes)) {
        geometry.attributes[name].array = array;
        geometry.attributes[name].needsUpdate = true;
      }
    } else {
      geometry.dispose();
      for (const [name, [array, size]] of Object.entries(attributes)) {
        geometry.setAttribute(name, new BufferAttribute(array, size).setUsage(DynamicDrawUsage));
      }
      geometry.setIndex(new BufferAttribute(data.indices, 1));
    }
    geometry.boundingBox = null;
    geometry.boundingSphere = roughBounds(data.positions);
    const { u, v } = surface.domain;
    material.uniforms.low.value.set(u[0], v[0]);
    material.uniforms.span.value.set(u[1] - u[0], v[1] - v[0]);
  }

  return {
    object3D: mesh,

    update({ object: { props }, value, selected }) {
      if (value !== surface || props.resolution !== resolution) {
        surface = value;
        resolution = props.resolution;
        rebuild();
      }
      styleSurface(material, props, selected);
    },

    /** Find the triangle under the ray, then move the hit onto the true surface. */
    pick(raycaster) {
      const [hit] = raycaster.intersectObject(mesh, false);
      if (!hit) return null;
      const { origin, direction } = raycaster.ray;
      const guess = { u: hit.uv.x, v: hit.uv.y, t: hit.distance };
      const exact = refineRayHit(surface, origin.toArray(), direction.toArray(), guess);
      if (exact) return { distance: exact.t, point: exact.p, u: exact.u, v: exact.v, domain: surface.domain };
      // At a silhouette the ray may graze the triangles and miss the surface itself. Use the surface
      // point with the triangle's parameters, which is still a true point of the surface.
      const { p } = surface.jet(guess.u, guess.v);
      return p.every(Number.isFinite) ? { distance: hit.distance, point: p, u: guess.u, v: guess.v, domain: surface.domain } : null;
    },

    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
