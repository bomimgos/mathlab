import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { cleanName, LibraryFiles } from '../desktop/files.js';
import { Desk, titleOf } from '../src/library/desk.js';
import { arrange, dateText, pageState } from '../src/library/items.js';

async function library(t) {
  const base = await mkdtemp(join(tmpdir(), 'mathlab-')), root = join(base, 'library'), bin = join(base, 'bin');
  await mkdir(bin);
  t.after(() => rm(base, { recursive: true, force: true }));
  let thrown = 0;
  const files = new LibraryFiles(root, { trash: (path) => rename(path, join(bin, String(thrown++))) });
  await files.list();
  return { files, root, base, bin, on: (...parts) => readFile(join(root, ...parts), 'utf8') };
}
const GRAPH = { name: 'graph-1', kind: 'nodes' };

test('a document is a folder with a text of the same name', async (t) => {
  const { files, on } = await library(t);
  const path = await files.create({ name: 'Homework 3', text: 'one', graphs: [GRAPH] });
  assert.equal(path, 'Homework 3/Homework 3.tex');
  assert.equal(await on('Homework 3', 'Homework 3.tex'), 'one');
  assert.deepEqual(await files.read(path), { text: 'one', graphs: [GRAPH] });
  assert.equal(await files.create({ name: 'homework 3', text: 'two' }), 'homework 3 2/homework 3 2.tex');
  await files.saveOutput(path, { pdf: new Uint8Array([1]), files: [['graph-1.pdf', new Uint8Array([2])]], at: Date.now() + 1 });
  const { items, folders } = await files.list();
  assert.deepEqual(items.map(({ name, folder }) => [name, folder]), [['Homework 3', ''], ['homework 3 2', '']]);
  assert.deepEqual(folders, []);
  assert.equal(pageState(items[0]), 'ready');
  assert.deepEqual((await files.extras(path)).map(([name]) => name), ['graph-1.pdf']);
});

test('files put there by hand are found, and a page belongs to the text of its name', async (t) => {
  const { files, root } = await library(t);
  await mkdir(join(root, 'Old', 'Deep'), { recursive: true });
  for (const name of ['Old/notes.tex', 'Old/notes.pdf', 'Old/paper.pdf', 'Old/Deep/x.TEX', 'Old/.hidden.tex', 'Old/list.txt']) await writeFile(join(root, name), 'x');
  const { items, folders } = await files.list();
  assert.deepEqual(items.map(({ path }) => path), ['Old/notes.tex', 'Old/paper.pdf', 'Old/Deep/x.TEX']);
  assert.deepEqual(folders, ['Old', 'Old/Deep']);
  assert.deepEqual(items.map(pageState).slice(0, 2).map((state) => state === 'none'), [false, false]);
  assert.equal(pageState(items[1]), 'only');
  // A text that gets a graph gets a folder, where the name of the graph is free.
  assert.deepEqual(await files.save('Old/notes.tex', { text: 'y', graphs: [GRAPH], before: 'x' }), { path: 'Old/notes/notes.tex' });
  assert.deepEqual((await readdir(join(root, 'Old', 'notes'))).toSorted(), ['.graphs.json', 'notes.pdf', 'notes.tex']);
});

test('a save never writes over what another program wrote', async (t) => {
  const { files, root, on } = await library(t);
  const path = await files.create({ name: 'A', text: 'one' });
  await writeFile(join(root, 'A', 'A.tex'), 'theirs');
  assert.deepEqual(await files.save(path, { text: 'mine', graphs: [], before: 'one' }), { changed: 'edited' });
  assert.equal(await on('A', 'A.tex'), 'theirs');
  await rm(join(root, 'A'), { recursive: true });
  assert.deepEqual(await files.save(path, { text: 'mine', graphs: [], before: 'one' }), { changed: 'gone' });
});

test('moving, renaming, copying and deleting take everything along', async (t) => {
  const { files, root, bin } = await library(t);
  const path = await files.create({ name: 'A', text: 'a', graphs: [GRAPH] });
  await files.saveOutput(path, { pdf: 'pdf', files: [], at: Date.now() });
  await files.makeFolder('', 'Course');
  const moved = await files.move(path, { folder: 'Course', name: 'B' });
  assert.equal(moved, 'Course/B/B.tex');
  assert.deepEqual((await readdir(join(root, 'Course', 'B'))).toSorted(), ['.graphs.json', 'B.pdf', 'B.tex']);
  assert.equal(await files.duplicate(moved), 'Course/B copy/B copy.tex');
  await assert.rejects(files.move(moved, { name: 'b COPY' }), /already/);
  assert.equal(await files.move('Course', { name: 'Kurs' }), 'Kurs');
  await assert.rejects(files.move('Kurs', { folder: 'Kurs' }), /itself/);
  await files.remove('Kurs/B/B.tex');
  assert.deepEqual((await files.list()).items.map((item) => item.path), ['Kurs/B copy/B copy.tex']);
  assert.equal((await readdir(bin)).length, 1);
});

test('nothing outside the library can be reached', async (t) => {
  const { files } = await library(t);
  await assert.rejects(files.read('../secret.tex'), /not in the library/);
  await assert.rejects(files.remove('a/../../b'), /not in the library/);
  assert.equal(cleanName(' ../a/b: c '), 'a b c');
  assert.throws(() => cleanName('///'), /name/);
});

test('an import brings the page and the pictures of a text, and reads old encodings', async (t) => {
  const { files, base } = await library(t);
  await mkdir(join(base, 'from', 'img'), { recursive: true });
  const at = (name) => join(base, 'from', name);
  await writeFile(at('paper.tex'), Buffer.from('\\usepackage[latin1]{inputenc}\r\n\\includegraphics[width=1cm]{img/cat}\r\nsch\xf6n', 'latin1'));
  await writeFile(at('paper.pdf'), 'pdf');
  await writeFile(at('img/cat.png'), 'cat');
  await writeFile(at('other.pdf'), 'pdf');
  assert.deepEqual(await files.import([at('paper.tex'), at('paper.pdf'), at('other.pdf')]), ['paper/paper.tex', 'other.pdf']);
  assert.equal((await files.read('paper/paper.tex')).text, '\\usepackage[utf8]{inputenc}\n\\includegraphics[width=1cm]{img/cat}\nschön');
  assert.deepEqual((await files.extras('paper/paper.tex')).map(([name]) => name), ['img/cat.png']);
  assert.deepEqual((await files.collect(['paper/paper.tex', 'other.pdf'], 'all')).map(([name]) => name).toSorted(), ['other.pdf', 'paper/img/cat.png', 'paper/paper.pdf', 'paper/paper.tex']);
  assert.deepEqual((await files.collect(['paper/paper.tex', 'other.pdf'], 'pdf')).map(([name]) => name), ['paper.pdf', 'other.pdf']);
});

test('the view of the library finds by name and folder, and orders by time or name', () => {
  const items = [{ name: 'Übung 10', folder: 'Analysis', text: 5, pdf: null }, { name: 'Übung 9', folder: 'Analysis/Alt', text: 9, pdf: 3 }, { name: 'Notes', folder: '', text: 7, pdf: 8 }];
  const names = (view) => arrange(items, { place: null, words: '', sort: 'recent', ...view }).map(({ name }) => name);
  assert.deepEqual(names({}), ['Übung 9', 'Notes', 'Übung 10']);
  assert.deepEqual(names({ sort: 'name', words: 'ubung ana' }), ['Übung 9', 'Übung 10']);
  assert.deepEqual(names({ place: 'Analysis/Alt' }), ['Übung 9']);
  assert.deepEqual(items.map(pageState), ['none', 'old', 'ready']);
  assert.equal(dateText(new Date(2026, 0, 4, 12).getTime(), new Date(2026, 0, 5, 9).getTime()), 'Yesterday');
});

test('the name of a new document comes from its title', () => {
  assert.equal(titleOf('% \\title{No}\n\\title{Limits \\& \\textbf{series}\\\\of $x^2$}'), 'Limits & series of x 2');
  assert.equal(titleOf('\\title{}'), 'Untitled');
  assert.equal(titleOf('hello'), 'Untitled');
});

test('the open document saves itself, follows its file and keeps both sides of a conflict', async (t) => {
  const { files, root, on } = await library(t);
  let tab = { text: '\\title{First}', figures: [] };
  const latex = { save: () => ({ ...tab }), open: ({ text, figures = [] }) => { tab = { text, figures }; }, avoid() {}, showPdf: async () => {} };
  const said = [];
  const desk = new Desk({ files, latex: () => latex, report: (text) => said.push(text) });
  await desk.adopt(null);
  await desk.flush();
  assert.equal(desk.path, null, 'a text nobody has touched is not saved');
  tab.text += ' more';
  await desk.flush();
  assert.equal(desk.path, 'First/First.tex');
  // Edits during a rename end up under the new name.
  tab.text += ' again';
  await desk.move(desk.path, { name: 'Second' });
  tab.text += '!';
  await desk.flush();
  assert.equal(await on('Second', 'Second.tex'), '\\title{First} more again!');
  // Another program writes: taken over when nothing is unsaved here, otherwise both stay.
  await writeFile(join(root, 'Second', 'Second.tex'), 'theirs');
  await desk.look();
  assert.equal(tab.text, 'theirs');
  await writeFile(join(root, 'Second', 'Second.tex'), 'theirs 2');
  tab.text = 'mine';
  await desk.flush();
  assert.equal(await on('Second', 'Second.tex'), 'theirs 2');
  assert.equal(desk.path, 'Second (from MathLab)/Second (from MathLab).tex');
  assert.match(said.at(-1), /beside it/);
  // A page is as old as the text that it was made from.
  const keep = await desk.begin();
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  tab.text = 'edited while compiling';
  await desk.flush();
  await keep({ pdf: 'pdf', files: [] });
  assert.equal(pageState((await files.list()).items.find(({ path }) => path === desk.path)), 'old');
  await desk.remove(desk.path, 'blank');
  assert.deepEqual([desk.path, tab.text], [null, 'blank']);
});
