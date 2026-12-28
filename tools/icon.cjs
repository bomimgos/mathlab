// Draws the icon of the Mac app: node tools/icon.cjs. Needs Playwright with a browser.
// The surface is the saddle z = x² − y², seen from above at an angle.
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright');

const N = 8, turn = 0.62, tilt = 0.95;
const point = (i, j) => {
  const x = (i / N) * 2 - 1, y = (j / N) * 2 - 1, z = (x * x - y * y) * 0.62;
  const a = x * Math.cos(turn) - y * Math.sin(turn), b = x * Math.sin(turn) + y * Math.cos(turn);
  return { x: 512 + a * 262, y: 520 + (b * Math.cos(tilt) - z * Math.sin(tilt)) * 262, z, depth: b };
};
const tiles = [];
for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
  const corners = [point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)];
  const mean = (key) => corners.reduce((sum, each) => sum + each[key], 0) / 4;
  const t = (mean('z') / 0.62 + 1) / 2, mix = (a, b) => Math.round(a + (b - a) * t);
  tiles.push({ depth: mean('depth'), path: `<path d="M${corners.map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z" fill="rgb(${mix(52, 150)} ${mix(92, 196)} ${mix(214, 255)})"/>` });
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="100%" height="100%"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#30363d"/><stop offset="1" stop-color="#14161a"/></linearGradient></defs>
<rect x="100" y="100" width="824" height="824" rx="186" fill="url(#g)"/><g stroke="#e8eefc" stroke-opacity=".75" stroke-width="5" stroke-linejoin="round">${tiles.toSorted((a, b) => a.depth - b.depth).map(({ path }) => path).join('')}</g></svg>`;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const parts = [];
  for (const [type, size] of [['icp4', 16], ['icp5', 32], ['ic07', 128], ['ic08', 256], ['ic09', 512], ['ic10', 1024], ['ic11', 32], ['ic12', 64], ['ic13', 256], ['ic14', 512]]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>*{margin:0}svg{display:block}</style>${svg}`);
    const png = await page.screenshot({ omitBackground: true });
    const head = Buffer.alloc(8);
    head.write(type);
    head.writeUInt32BE(png.length + 8, 4);
    parts.push(head, png);
    if (size === 1024 && process.argv[2]) writeFileSync(process.argv[2], png);
  }
  await browser.close();
  const body = Buffer.concat(parts), head = Buffer.alloc(8);
  head.write('icns');
  head.writeUInt32BE(body.length + 8, 4);
  writeFileSync(join(__dirname, '../desktop/icon.icns'), Buffer.concat([head, body]));
})();
