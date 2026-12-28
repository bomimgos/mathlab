/**
 * Reads the packed files of the two large engines, LaTeX and Python. Each engine's folder has a `files.json` that names
 * them, because they come in two forms: compressed in the repository, and as plain JSON in the copy that
 * `tools/hosted.js` makes for hosts that serve no compressed files.
 *
 * A JSON pack is an object from path to content: a string, or { base64 } for a file that is not text.
 */
const decoder = new TextDecoder();
const encoder = new TextEncoder();

export async function response(url) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${new URL(url).pathname.split('/').pop()} could not be loaded (${answer.status})`);
  return answer;
}

/** The whole file as an ArrayBuffer, unzipped if it is a .bin. `onBytes(count)` is told of each piece that arrives. */
export async function download(url, onBytes = () => {}) {
  const watched = new TransformStream({ transform(chunk, controller) { onBytes(chunk.length); controller.enqueue(chunk); } });
  const pieces = (await response(url)).body.pipeThrough(watched);
  return new Response(url.endsWith('.bin') ? pieces.pipeThrough(new DecompressionStream('gzip')) : pieces).arrayBuffer();
}

function fromBase64(text) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(text);
  return Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
}

/** @returns {[string, Uint8Array][]} the files in a JSON pack */
export function readJsonPack(buffer) {
  return Object.entries(JSON.parse(decoder.decode(buffer)))
    .map(([path, content]) => [path, typeof content === 'string' ? encoder.encode(content) : fromBase64(content.base64)]);
}

/** @returns {[string, Uint8Array][]} the files in a pack that `tools/tex/pack.js` wrote */
export function readBinaryPack(buffer) {
  const size = new DataView(buffer).getUint32(0, true);
  let at = 4 + size;
  return JSON.parse(decoder.decode(new Uint8Array(buffer, 4, size))).map(([path, length]) => {
    const file = [path, new Uint8Array(buffer, at, length)];
    at += length;
    return file;
  });
}
