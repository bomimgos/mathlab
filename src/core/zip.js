/** Writes a ZIP archive without compressing, which keeps this short: PDF and PNG files are compressed already. */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function checksum(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = TABLE[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** @param {[string, string | Uint8Array][]} files @returns {Uint8Array} */
export function zip(files) {
  const encoder = new TextEncoder();
  const parts = [], index = [];
  let at = 0;
  const push = (list, bytes) => { list.push(bytes); return bytes.length; };
  const record = (signature, fields) => {
    const view = new DataView(new ArrayBuffer(4 + fields.reduce((sum, [size]) => sum + size, 0)));
    view.setUint32(0, signature, true);
    let place = 4;
    for (const [size, value] of fields) { if (size === 2) view.setUint16(place, value, true); else view.setUint32(place, value, true); place += size; }
    return new Uint8Array(view.buffer);
  };
  const DAY = (1 << 5) | 1; // 1 January 1980, the earliest date the format can hold
  for (const [name, content] of files) {
    const title = encoder.encode(name), bytes = typeof content === 'string' ? encoder.encode(content) : content;
    const shared = [[2, 0x0800], [2, 0], [2, 0], [2, DAY], [4, checksum(bytes)], [4, bytes.length], [4, bytes.length], [2, title.length], [2, 0]];
    const start = at;
    at += push(parts, record(0x04034b50, [[2, 20], ...shared])) + push(parts, title) + push(parts, bytes);
    push(index, record(0x02014b50, [[2, 20], [2, 20], ...shared, [2, 0], [2, 0], [2, 0], [4, 0], [4, start]]));
    push(index, title);
  }
  const size = index.reduce((sum, { length }) => sum + length, 0);
  const all = [...parts, ...index, record(0x06054b50, [[2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, at], [2, 0]])];
  const out = new Uint8Array(all.reduce((sum, { length }) => sum + length, 0));
  let place = 0;
  for (const each of all) { out.set(each, place); place += each.length; }
  return out;
}
