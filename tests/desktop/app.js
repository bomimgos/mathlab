/**
 * Uses the Mac app the way a person does. `node tests/desktop/app.js [program] [folder for pictures]`
 * Without a program it starts the app from the sources.
 */
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron } from 'playwright-core';

const [program, pictures] = process.argv.slice(2);
const base = await mkdtemp(join(tmpdir(), 'mathlab-app-')), library = join(base, 'Library');
if (pictures) await mkdir(pictures, { recursive: true });
const options = {
  executablePath: program ? resolve(program) : createRequire(import.meta.url)('electron'),
  args: [...(program ? [] : [resolve(import.meta.dirname, '../..')]), ...(process.getuid() === 0 ? ['--no-sandbox'] : []), ...(process.platform === 'linux' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])],
  env: { ...process.env, MATHLAB_LIBRARY: library, MATHLAB_DATA: join(base, 'data') },
};
let app, page, problems = [];
async function start() {
  app = await _electron.launch(options);
  page = await app.firstWindow();
  page.setDefaultTimeout(15_000);
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
  await page.waitForSelector('[data-tool=library]');
  await page.waitForFunction(() => 'desktop' in document.documentElement.dataset);
}
const step = async (name, run) => {
  const from = Date.now();
  try { await run(); } catch (error) { if (pictures) await page.screenshot({ path: join(pictures, 'failed.png') }); console.log(`FAILED  ${name}\n${problems.join('\n')}`); throw error; }
  console.log(`ok  ${name}  (${Date.now() - from} ms)`);
};
const picture = async (name) => { if (pictures) await page.screenshot({ path: join(pictures, `${name}.png`) }); };
const until = async (test, what) => { for (let i = 0; i < 100; i++) { if (await test().catch(() => false)) return; await new Promise((next) => { setTimeout(next, 100); }); } throw new Error(`Waited too long for ${what}`); };
const tab = (id) => page.click(`[role=tab][data-tool=${id}]`);
const row = (name) => page.locator('.library-rows li').filter({ has: page.locator('.title', { hasText: new RegExp(`^${name}(Open)?$`) }) });
const text = (name) => readFile(join(library, name), 'utf8');
const fill = async (label, value) => page.locator('dialog.ask').getByLabel(label, { exact: true }).fill(value);
const confirm = () => page.click('dialog.ask .primary');

try {
  await step('the app starts and leaves the library empty', async () => {
    await start();
    assert.deepEqual(await readdir(library), []);
    await tab('library');
    await page.getByText('Your documents appear here').waitFor();
    await picture('1-empty');
  });
  await step('a new document is a file at once', async () => {
    await page.locator('.library-bar').getByRole('button', { name: /^New/ }).click();
    await page.getByRole('menuitem', { name: /Homework/ }).click();
    await fill('Name', 'Homework 3');
    await confirm();
    await page.waitForSelector('.latex:not([hidden])');
    assert.match(await text('Homework 3/Homework 3.tex'), /documentclass/);
  });
  await step('writing saves itself', async () => {
    await page.click('.cm-content');
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.type('% typed\n');
    await until(async () => (await text('Homework 3/Homework 3.tex')).startsWith('% typed'), 'the save');
  });
  await step('a graph and a compile put the page and the picture beside the text', async () => {
    await page.click('[data-menu=Add]');
    await page.getByRole('menuitem', { name: '2D graph' }).click();
    await page.click('[data-menu=Add]');
    await page.getByRole('menuitem', { name: '3D scene' }).click();
    await page.keyboard.press('ControlOrMeta+Enter');
    await page.waitForSelector('.latex .pdf-page canvas', { timeout: 180_000 });
    await until(async () => (await stat(join(library, 'Homework 3/Homework 3.pdf'))).size > 5000, 'the PDF');
    assert.deepEqual((await readdir(join(library, 'Homework 3'))).toSorted(), ['.graphs.json', 'Homework 3.pdf', 'Homework 3.tex', 'graph-1.pdf', 'graph-2.png']);
    await picture('2-latex');
  });
  await step('a second document, and files put in the folder by hand, appear', async () => {
    await page.keyboard.press('ControlOrMeta+n');
    await fill('Name', 'Lecture 1');
    await confirm();
    await until(() => text('Lecture 1/Lecture 1.tex'), 'the document');
    await mkdir(join(library, 'Analysis'));
    await writeFile(join(library, 'Analysis', 'Reading.pdf'), await readFile(join(library, 'Homework 3/Homework 3.pdf')));
    await tab('library');
    await row('Reading').waitFor();
    await row('Reading').click();
    await page.waitForSelector('.library .pdf-page canvas');
    await row('Homework 3').click();
    await page.waitForFunction(() => document.querySelector('.library-head h2').textContent === 'Homework 3' && document.querySelector('.library .pdf-page canvas'));
    await page.waitForTimeout(500);
    await picture('3-library');
  });
  await step('renaming and moving take the files along', async () => {
    await page.locator('.library-actions').getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Rename…' }).click();
    await fill('Name', 'Homework 4');
    await confirm();
    await row('Homework 4').waitFor();
    await page.locator('.library-actions').getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Move to a folder…' }).click();
    await page.locator('dialog.ask select').selectOption('Analysis');
    await confirm();
    await until(() => stat(join(library, 'Analysis/Homework 4/Homework 4.pdf')), 'the move');
  });
  await step('exports hold the right files', async () => {
    for (const [name, title, start] of [['page.pdf', 'PDF', '%PDF'], ['text.tex', '.tex file', '% typed'], ['all.zip', 'Everything as .zip', 'PK']]) {
      await app.evaluate(({ dialog }, filePath) => { dialog.showSaveDialog = async () => ({ filePath }); }, join(base, name));
      await page.locator('.library-actions').getByRole('button', { name: 'Export' }).click();
      await page.getByRole('menuitem', { name: title }).first().click();
      await until(async () => (await readFile(join(base, name), 'latin1')).startsWith(start), name);
    }
    await page.locator('.library-rows').focus();
    await page.keyboard.press('ControlOrMeta+a');
    const folder = join(base, 'exported');
    await mkdir(folder);
    await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ filePaths: [path] }); }, folder);
    await page.locator('.library-actions').getByRole('button', { name: 'Export' }).click();
    await page.getByRole('menuitem', { name: 'PDFs' }).click();
    await until(async () => (await readdir(folder)).length === 2, 'both PDFs');
  });
  await step('opening from the library shows the last page without a compile, and graphs stay editable', async () => {
    await row('Homework 4').dblclick();
    await page.waitForSelector('.latex:not([hidden]) .pdf-page canvas');
    await page.locator('.tex-graphs').getByText('graph-1').waitFor();
  });
  await step('a change by another program shows', async () => {
    const path = join(library, 'Analysis/Homework 4/Homework 4.tex');
    await writeFile(path, (await readFile(path, 'utf8')).replace('% typed', '% from elsewhere'));
    await page.locator('.cm-line', { hasText: '% from elsewhere' }).waitFor();
  });
  await step('both side panels minimise, stay so, and come back', async () => {
    const width = () => page.locator('.stage').evaluate((stage) => [stage.offsetLeft, innerWidth - stage.offsetLeft - stage.offsetWidth]);
    for (const id of ['space', 'plane', 'nodes', 'calculator', 'latex', 'library']) {
      await tab(id);
      const [left, right] = await width();
      assert.ok(left > 300);
      await page.click('.left-handle');
      if (right) await page.click('.right-handle');
      assert.deepEqual(await width(), [0, 0], id);
      if (id === 'space') { await page.waitForTimeout(400); await picture('5-minimised'); }
      await page.click('.left-handle');
      if (right) await page.click('.right-handle');
      assert.deepEqual(await width(), [left, right], id);
    }
    await tab('space');
    await page.click('text=Split');
    await picture('6-split');
    await page.click('.left-handle');
    assert.deepEqual(await width(), [0, 0], 'split');
    await page.waitForTimeout(300);
    await picture('7-split-minimised');
    await page.click('.left-handle');
    await page.click('.modes >> text=One');
    await page.click('.right-handle');
  });
  await step('a click outside closes a menu', async () => {
    await tab('space');
    const region = () => page.locator('.topbar').evaluate((bar) => getComputedStyle(bar).getPropertyValue('-webkit-app-region') || getComputedStyle(bar).getPropertyValue('app-region'));
    assert.equal(await region(), 'drag');
    // Places without a button, wherever they are in a window of this size: the bar, the scene, a panel and the status line.
    const places = await page.evaluate(() => ['.topbar', '.viewport canvas', '.panel.left', '.status'].map((name) => {
      const { left, right, top, bottom } = document.querySelector(name).getBoundingClientRect();
      for (let y = bottom - 6; y > top; y -= 6) for (let x = right - 6; x > left; x -= 6) {
        const hit = document.elementFromPoint(x, y);
        if (hit?.closest(name) && !hit.closest('button, input, a')) return [x, y];
      }
      throw new Error(`No free place in ${name}`);
    }));
    for (const [x, y] of places) {
      await page.click('[data-menu=File]');
      await page.waitForSelector('.menu:popover-open');
      // The clicks of this test skip the window. A real one never reaches the page while the bar moves the window.
      assert.equal(await region(), 'no-drag');
      await page.mouse.click(x, y);
      assert.equal(await page.locator('.menu:popover-open').count(), 0, `at ${x}, ${y}`);
    }
  });
  await step('the menu bar runs commands', async () => {
    await app.evaluate(({ Menu }) => { Menu.getApplicationMenu().items.find(({ label }) => label === 'View').submenu.items.find(({ label }) => label === 'Calculator').click(); });
    await page.waitForSelector('.calculator:not([hidden])');
    await page.locator('.entry').fill('int x*cos(x) dx');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.answer math', { timeout: 180_000 });
    await tab('space');
    await page.waitForTimeout(1500);
    await picture('4-space');
    await tab('latex');
  });
  await step('closing right after typing loses nothing, and the next start continues there', async () => {
    await page.click('.cm-content');
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.type('% last words\n');
    await app.close();
    assert.match(await text('Analysis/Homework 4/Homework 4.tex'), /^% last words/);
    await start();
    await page.locator('.tex-document .name', { hasText: 'Homework 4' }).waitFor();
    assert.ok(await page.locator('#app.toggle-right').count(), 'the right panel is still minimised');
    await page.locator('.cm-line', { hasText: '% last words' }).waitFor();
    assert.deepEqual((await readdir(library)).filter((name) => !name.startsWith('.')).toSorted(), ['Analysis', 'Lecture 1']);
  });
  await step('nothing went wrong unseen', async () => { assert.deepEqual(problems, []); });
} finally {
  await app?.close().catch(() => {});
  await rm(base, { recursive: true, force: true });
}
