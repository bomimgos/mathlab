/**
 * Lines, arrows and dots have light colours, made for a dark background: pale yellow on white paper cannot be seen.
 * On a bright background this limits their luminance. The hue stays, so a colour keeps its meaning. It is done in the
 * shader for all of them at once, so no view has to know what is behind it.
 */
import { LineBasicMaterial, MeshBasicMaterial } from 'three';

const NO_LIMIT = 10;
const ON_BRIGHT = 0.24; // about 3.5 to 1 against paper, enough for a thin line
const brightest = { value: NO_LIMIT };

export function inkFor(bright) { brightest.value = bright ? ON_BRIGHT : NO_LIMIT; }

function limitLuminance(shader) {
  shader.uniforms.brightest = brightest;
  shader.fragmentShader = `uniform float brightest;\n${shader.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
    gl_FragColor.rgb *= min(1.0, brightest / max(dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 1e-4));`)}`;
}
for (const material of [LineBasicMaterial, MeshBasicMaterial]) material.prototype.onBeforeCompile = limitLuminance;
