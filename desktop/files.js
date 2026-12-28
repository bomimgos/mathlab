/**
 * The library on the disk: ordinary files in an ordinary folder, so that Finder, backups and other programs can use them too.
 *
 *   MathLab/
 *     Analysis/                 a folder
 *       Homework 3/             a document: a folder that holds a .tex file of the same name
 *         Homework 3.tex
 *         Homework 3.pdf        the last page that was compiled
 *         graph-1.pdf           graphs of the text, as LaTeX includes them
 *         .graphs.json          the same graphs, in the form that can still be edited
 *       Old notes.tex           a document too, one that somebody put here by hand
 *
 * There is no index beside the files. The folder is read again whenever something changes, so it can never disagree with them.
 * Every path in this file is relative to the library, with / between the parts.
 */
import { randomBytes } from 'node:crypto';
import { copyFile, cp, mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, posix, resolve, sep } from 'node:path';

const GRAPHS = '.graphs.json';
const MAX_DEPTH = 8, MAX_ENTRIES = 20_000;
const MAX_EXTRA = 60_000_000; // bytes of pictures and other files handed to LaTeX with one text
const EXTRA = new Set(['.png', '.jpg', '.jpeg', '.pdf', '.tex', '.sty', '.cls', '.csv', '.dat', '.txt', '.bbl']);

const same = (a, b) => a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase(); // as a Mac compares names
const isText = (path) => extname(path).toLowerCase() === '.tex';
const isPdf = (path) => extname(path).toLowerCase() === '.pdf';
const stem = (path) => basename(path, extname(path));
const missing = (error) => error.code === 'ENOENT' || error.code === 'ENOTDIR';
const found = async (path) => { try { return await stat(path); } catch (error) { if (missing(error)) return null; throw error; } };
const byName = (a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });

/** A name that every file system takes and that does not hide the file. */
export function cleanName(name) {
  const clean = String(name).normalize('NFC').replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 100).trim();
  if (!clean) throw new Error('Please give it a name.');
  return clean;
}

/** Written beside the old file and then put in its place, so a crash leaves the one or the other and never half of both. */
async function write(path, content) {
  const draft = join(dirname(path), `.${randomBytes(6).toString('hex')}.tmp`);
  try {
    await writeFile(draft, content);
    await rename(draft, path);
  } catch (error) { await rm(draft, { force: true }); throw error; }
}

/** Text of any age: UTF-8, or the encoding that Windows and older LaTeX files used. */
function decode(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch {
    return new TextDecoder('windows-1252').decode(bytes).replace(/(\\usepackage\[)(?:latin1|ansinew|cp1252)(\]\{inputenc\})/, '$1utf8$2');
  }
}

export class LibraryFiles {
  /** @param {string} root  @param {{trash: (path: string) => Promise<void>}} system */
  constructor(root, { trash }) {
    this.root = resolve(root);
    this.trash = trash;
  }

  /** Where something of the library is on the disk. */
  at(path) {
    const full = resolve(this.root, ...String(path).split('/'));
    if (full !== this.root && !full.startsWith(this.root + sep)) throw new Error('That is not in the library.');
    return full;
  }

  /** What stands for a document when it is moved: its own folder, or the bare files. */
  #parts(path) {
    const folder = posix.dirname(path);
    const own = folder !== '.' && isText(path) && same(posix.basename(folder), stem(path));
    return { own, folder: own ? posix.dirname(folder).replace(/^\.$/, '') : folder.replace(/^\.$/, ''), unit: own ? folder : path };
  }

  /** The path of a PDF that belongs to a text, or of a PDF that stands alone. */
  pdfOf(path) { return path.replace(/\.tex$/i, '.pdf'); }

  /** @returns {Promise<{root: string, folders: string[], items: {path: string, name: string, folder: string, text: number | null, pdf: number | null}[]}>} times are in milliseconds */
  async list() {
    await mkdir(this.root, { recursive: true });
    const folders = [], items = [];
    let count = 0;
    const visit = async (folder, depth) => {
      const entries = (await readdir(this.at(folder), { withFileTypes: true })).filter(({ name }) => !name.startsWith('.')).toSorted((a, b) => byName(a.name, b.name));
      count += entries.length;
      if (count > MAX_ENTRIES) throw new Error('This folder holds too many files for a library. Choose a smaller one.');
      const files = entries.filter((entry) => entry.isFile()).map(({ name }) => name);
      const path = (name) => (folder ? `${folder}/${name}` : name);
      const own = folder && files.find((name) => isText(name) && same(stem(name), posix.basename(folder)));
      const add = async (name, where) => {
        const pdf = isText(name) ? files.find((each) => isPdf(each) && same(stem(each), stem(name))) : name;
        const [text, page, graphs] = await Promise.all([isText(name) && found(this.at(path(name))), pdf && found(this.at(path(pdf))), own === name && found(this.at(path(GRAPHS)))]);
        if (!text && !page) return; // gone since the folder was read
        items.push({ path: path(name), name: stem(name), folder: where, text: text ? Math.max(text.mtimeMs, graphs ? graphs.mtimeMs : 0) : null, pdf: page ? page.mtimeMs : null });
      };
      if (own) { await add(own, posix.dirname(folder).replace(/^\.$/, '')); return; } // the rest are its pictures and chapters
      if (folder) folders.push(folder);
      const texts = files.filter((name) => isText(name));
      for (const name of texts) await add(name, folder);
      for (const name of files) if (isPdf(name) && !texts.some((text) => same(stem(text), stem(name)))) await add(name, folder);
      if (depth < MAX_DEPTH) for (const entry of entries) if (entry.isDirectory()) await visit(path(entry.name), depth + 1);
    };
    await visit('', 0);
    return { root: this.root, folders, items };
  }

  /** @returns {Promise<{text: string, graphs: object[]} | null>} null when it is not there any more */
  async read(path) {
    let bytes, text;
    try { bytes = await readFile(this.at(path)); } catch (error) { if (missing(error)) return null; throw error; }
    // Read as anything else, a save would write wrong letters over the right ones.
    try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); } catch { throw new Error(`“${stem(path)}” is not saved as UTF-8. Import it, which makes a copy that is.`); }
    let graphs = [];
    if (this.#parts(path).own) {
      try {
        const saved = JSON.parse(await readFile(this.at(posix.join(posix.dirname(path), GRAPHS)), 'utf8'));
        if (Array.isArray(saved?.graphs)) graphs = saved.graphs;
      } catch (error) { if (!missing(error) && !(error instanceof SyntaxError)) throw error; }
    }
    return { text, graphs };
  }

  async readPdf(path) {
    try { return new Uint8Array(await readFile(this.at(this.pdfOf(path)))); } catch (error) { if (missing(error)) return null; throw error; }
  }

  /** The other files beside a text that has a folder of its own, for \includegraphics and \input. @returns {Promise<[string, Uint8Array][]>} */
  async extras(path) {
    const { own, unit } = this.#parts(path);
    if (!own) return [];
    const files = [];
    let size = 0;
    const visit = async (folder, depth) => {
      for (const entry of await readdir(this.at(posix.join(unit, folder)), { withFileTypes: true })) {
        const name = posix.join(folder, entry.name);
        if (entry.name.startsWith('.')) continue;
        if (entry.isDirectory()) { if (depth < 3) await visit(name, depth + 1); continue; }
        if (!entry.isFile() || !EXTRA.has(extname(name).toLowerCase()) || name === posix.basename(path) || name === posix.basename(this.pdfOf(path)) || name === 'main.tex') continue;
        const full = this.at(posix.join(unit, name));
        size += (await stat(full)).size;
        if (size > MAX_EXTRA) throw new Error('The files beside this text are more than 60 MB together, which is too much for LaTeX here.');
        files.push([name, new Uint8Array(await readFile(full))]);
      }
    };
    await visit('', 0);
    return files;
  }

  async #freeName(folder, name, taken) {
    for (let number = 1; ; number++) {
      const next = number === 1 ? name : `${name} ${number}`;
      if (!(await taken(next))) return next;
    }
  }
  async #exists(folder) {
    await mkdir(this.at(folder), { recursive: true });
    const names = (await readdir(this.at(folder))).map((name) => name.normalize('NFC'));
    return (...wanted) => wanted.some((name) => names.some((each) => same(each, name)));
  }

  /** Start a document. @returns {Promise<string>} its path */
  async create({ folder = '', name, text, graphs = [] }) {
    const has = await this.#exists(folder);
    const free = await this.#freeName(folder, cleanName(name), (next) => has(next, `${next}.tex`, `${next}.pdf`));
    const path = posix.join(folder, free, `${free}.tex`);
    await mkdir(this.at(posix.dirname(path)));
    await this.save(path, { text, graphs });
    return path;
  }

  /**
   * Save the text and graphs of a document.
   * @param {{text: string, graphs: object[], before?: string}} content `before` is the text that the app last read or wrote
   * @returns {Promise<{path: string} | {changed: 'gone' | 'edited'}>} `changed` when somebody else was there, and then nothing is written
   */
  async save(path, { text, graphs, before }) {
    if (before !== undefined) {
      const now = await this.read(path);
      if (!now) return { changed: 'gone' };
      if (now.text !== before && now.text !== text) return { changed: 'edited' };
    }
    let place = path;
    if (graphs.length && !this.#parts(path).own) place = await this.#ownFolder(path); // graphs need a place where their names are free
    if (text !== before) await write(this.at(place), text);
    const { own, unit } = this.#parts(place);
    if (own) {
      const beside = this.at(posix.join(unit, GRAPHS));
      const next = `${JSON.stringify({ format: 'mathlab-graphs', version: 1, graphs })}\n`;
      let old = null;
      try { old = await readFile(beside, 'utf8'); } catch (error) { if (!missing(error)) throw error; }
      if (old !== next && (graphs.length || old !== null)) await write(beside, next);
    }
    return { path: place };
  }

  async #ownFolder(path) {
    const folder = posix.dirname(path).replace(/^\.$/, ''), name = stem(path);
    const has = await this.#exists(folder);
    const free = await this.#freeName(folder, name, (next) => has(next) || (next !== name && has(`${next}.tex`, `${next}.pdf`)));
    const next = posix.join(folder, free, `${free}.tex`);
    await mkdir(this.at(posix.dirname(next)));
    await rename(this.at(path), this.at(next));
    if (await found(this.at(this.pdfOf(path)))) await rename(this.at(this.pdfOf(path)), this.at(this.pdfOf(next)));
    return next;
  }

  /**
   * Keep what a compile made: the page, and the graphs as files so that the .tex compiles anywhere.
   * The page gets the time `at` of the text it shows, so one that was edited meanwhile counts as newer than its page.
   */
  async saveOutput(path, { pdf, files, at }) {
    if (this.#parts(path).own) for (const [name, content] of files) await write(this.at(posix.join(posix.dirname(path), cleanName(name))), content);
    await write(this.at(this.pdfOf(path)), pdf);
    await utimes(this.at(this.pdfOf(path)), at / 1000, at / 1000);
  }

  async makeFolder(folder, name) {
    const has = await this.#exists(folder);
    const clean = cleanName(name);
    if (has(clean)) throw new Error(`There is already something called “${clean}” here.`);
    const path = posix.join(folder, clean);
    await mkdir(this.at(path));
    return path;
  }

  /** Move or rename a document, a PDF or a folder. @returns {Promise<string>} the new path */
  async move(path, { folder, name }) {
    if (extname(path) === '' || (await stat(this.at(path))).isDirectory()) return this.#moveFolder(path, { folder, name });
    const { own, unit, folder: from } = this.#parts(path);
    const to = folder ?? from, next = name === undefined ? stem(path) : cleanName(name), ending = extname(path);
    if (to === from && next === stem(path)) return path;
    const has = await this.#exists(to);
    // Only the size of letters changes, which a Mac takes for the same name.
    const onlyCase = to === from && same(next, stem(path));
    if (!onlyCase && has(next, `${next}.tex`, `${next}.pdf`)) throw new Error(`There is already something called “${next}” ${to ? `in ${to}` : 'there'}.`);
    if (!own) {
      const target = posix.join(to, next + ending);
      await rename(this.at(path), this.at(target));
      if (isText(path) && await found(this.at(this.pdfOf(path)))) await rename(this.at(this.pdfOf(path)), this.at(this.pdfOf(target)));
      return target;
    }
    const home = posix.join(to, next);
    await rename(this.at(unit), this.at(home));
    for (const end of ['.tex', '.pdf']) {
      const old = this.at(posix.join(home, stem(path) + end));
      if (next !== stem(path) && await found(old)) await rename(old, this.at(posix.join(home, next + end)));
    }
    return posix.join(home, `${next}.tex`);
  }

  async #moveFolder(path, { folder, name }) {
    if (!path) throw new Error('The library itself cannot be moved here.');
    const from = posix.dirname(path).replace(/^\.$/, ''), to = folder ?? from;
    const next = name === undefined ? posix.basename(path) : cleanName(name), target = posix.join(to, next);
    if (target === path) return path;
    if (`${to}/`.startsWith(`${path}/`)) throw new Error('A folder cannot go into itself.');
    const has = await this.#exists(to);
    if (!(to === from && same(next, posix.basename(path))) && has(next)) throw new Error(`There is already something called “${next}” ${to ? `in ${to}` : 'there'}.`);
    if (await found(this.at(posix.join(path, `${next}.tex`)))) throw new Error(`This folder holds a text called “${next}”, so it needs another name.`);
    await rename(this.at(path), this.at(target));
    return target;
  }

  async duplicate(path) {
    const { own, unit, folder } = this.#parts(path);
    const has = await this.#exists(folder);
    const next = await this.#freeName(folder, `${stem(path)} copy`, (each) => has(each, `${each}.tex`, `${each}.pdf`));
    if (!own) {
      const target = posix.join(folder, next + extname(path));
      await copyFile(this.at(path), this.at(target));
      if (isText(path) && await found(this.at(this.pdfOf(path)))) await copyFile(this.at(this.pdfOf(path)), this.at(this.pdfOf(target)));
      return target;
    }
    await cp(this.at(unit), this.at(posix.join(folder, next)), { recursive: true, preserveTimestamps: true });
    for (const end of ['.tex', '.pdf']) {
      const old = this.at(posix.join(folder, next, stem(path) + end));
      if (await found(old)) await rename(old, this.at(posix.join(folder, next, next + end)));
    }
    return posix.join(folder, next, `${next}.tex`);
  }

  /** Into the Trash, from where the person can take it back. */
  async remove(path) {
    if (!path) throw new Error('The library itself cannot be deleted here.');
    if ((await stat(this.at(path))).isDirectory()) { await this.trash(this.at(path)); return; }
    const { own, unit } = this.#parts(path);
    await this.trash(this.at(unit));
    if (!own && isText(path) && await found(this.at(this.pdfOf(path)))) await this.trash(this.at(this.pdfOf(path)));
  }

  /** Copy files from elsewhere into the library. A .tex brings the PDF of the same name. @returns {Promise<string[]>} the new paths */
  async import(sources, folder = '') {
    const made = [];
    for (const source of sources) {
      const name = cleanName(stem(source));
      const text = sources.find((each) => isText(each) && dirname(each) === dirname(source) && same(stem(each), stem(source)));
      if (!isText(source)) {
        if (text) continue; // comes with its text
        const has = await this.#exists(folder);
        const free = await this.#freeName(folder, name, (next) => has(next, `${next}.tex`, `${next}.pdf`));
        await copyFile(source, this.at(posix.join(folder, `${free}.pdf`)));
        made.push(posix.join(folder, `${free}.pdf`));
        continue;
      }
      const content = decode(await readFile(source)).replaceAll('\r\n', '\n');
      const path = await this.create({ folder, name, text: content });
      const page = join(dirname(source), `${stem(source)}.pdf`);
      if (await found(page)) await copyFile(page, this.at(this.pdfOf(path)));
      // Pictures that the text names, wherever they are below its folder.
      for (const [, , wanted] of content.matchAll(/\\(includegraphics|input|include)\s*(?:\[[^\]]*\])?\s*\{([^}]+)\}/g)) {
        for (const end of ['', '.pdf', '.png', '.jpg', '.jpeg', '.tex']) {
          const from = resolve(dirname(source), wanted.trim() + end);
          if (!from.startsWith(dirname(source) + sep) || !EXTRA.has(extname(from).toLowerCase()) || !(await found(from))?.isFile()) continue;
          const to = join(this.at(posix.dirname(path)), from.slice(dirname(source).length + 1));
          if (await found(to)) break;
          await mkdir(dirname(to), { recursive: true });
          await copyFile(from, to);
          break;
        }
      }
      made.push(path);
    }
    return made;
  }

  /**
   * What an export contains.
   * @param {string[]} paths  @param {'pdf' | 'tex' | 'all'} kind
   * @returns {Promise<[string, Uint8Array][]>} files, with a folder for each document when kind is 'all'
   */
  async collect(paths, kind) {
    const files = [], names = new Set();
    const add = async (name, path) => {
      let next = name;
      for (let number = 2; names.has(next.toLowerCase()); number++) next = name.replace(/(\.[^./]*)?$/, (end) => ` ${number}${end}`);
      names.add(next.toLowerCase());
      files.push([next, new Uint8Array(await readFile(this.at(path)))]);
    };
    for (const path of paths) {
      const { own, unit } = this.#parts(path), pdf = this.pdfOf(path);
      if (kind === 'pdf') { if (await found(this.at(pdf))) await add(`${stem(path)}.pdf`, pdf); continue; }
      if (kind === 'tex') { if (isText(path)) await add(`${stem(path)}.tex`, path); continue; }
      if (!own) {
        await add(posix.basename(path), path);
        if (pdf !== path && await found(this.at(pdf))) await add(posix.basename(pdf), pdf);
        continue;
      }
      const visit = async (folder) => {
        for (const entry of await readdir(this.at(folder), { withFileTypes: true })) {
          if (entry.name.startsWith('.')) continue;
          const inner = posix.join(folder, entry.name);
          if (entry.isDirectory()) await visit(inner); else if (entry.isFile()) await add(posix.join(posix.basename(unit), posix.relative(unit, inner)), inner);
        }
      };
      await visit(unit);
    }
    return files;
  }
}
