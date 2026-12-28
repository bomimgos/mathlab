/**
 * The document of the library that lies open in the LaTeX tab. It saves itself while the person writes, notices when another
 * program changes the file, and never writes over work that it has not seen.
 *
 * Saving, opening, moving and deleting all touch the same files, so they wait for each other in one queue. Without it a save
 * that is under way could bring back a document under its old name just after it was renamed.
 */
import { Emitter } from '../core/emitter.js';

const PAUSE = 800; // milliseconds without a change before the text is saved
const MAX_TEXT = 2_000_000;
const wait = (time) => new Promise((resolve) => { setTimeout(resolve, time); });

/** The title that a text gives itself, as a name for its file. */
export function titleOf(text) {
  const from = /^[^%\n]*\\title\s*(?:\[[^\]]*\])?\s*\{/m.exec(text);
  if (!from) return 'Untitled';
  let depth = 1, at = from.index + from[0].length;
  const start = at;
  for (; at < text.length && depth; at++) if (text[at] === '\\') at++; else if (text[at] === '{') depth++; else if (text[at] === '}') depth--;
  const plain = text.slice(start, at - 1).replace(/\\\\(\[[^\]]*\])?/g, ' ').replace(/\\[a-zA-Z]+\*?/g, ' ').replace(/[\\{}$~^_]/g, ' ').replace(/[/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).trim();
  return plain || 'Untitled';
}

/** Emits 'change' when the document, its name or its state is another one. */
export class Desk extends Emitter {
  #doc = { path: null, text: '', graphs: '[]' }; // `text` and `graphs` as the tab had them when they were last the same as the files
  #queue = Promise.resolve();
  #timer = null;
  #waiting = false;
  problem = null;

  /** @param {{files: object, latex: () => object, report: (text: string) => void}} parts `files` is the library of the app */
  constructor({ files, latex, report }) {
    super();
    Object.assign(this, { files, latex, report });
  }

  get path() { return this.#doc.path; }
  get name() { return this.path?.replace(/^.*\//, '').replace(/\.[^.]*$/, '') ?? null; }
  get folder() {
    const parts = this.path?.split('/').slice(0, -1) ?? [];
    return (parts.at(-1) === this.name ? parts.slice(0, -1) : parts).join('/');
  }
  get state() { return this.problem ? 'failed' : this.#waiting ? 'waiting' : this.path ? 'saved' : 'draft'; }

  #now() { const { text, figures } = this.latex().save(); return { text, figures, graphs: JSON.stringify(figures) }; }
  #isClean(now = this.#now()) { return now.text === this.#doc.text && now.graphs === this.#doc.graphs; }

  /** Do something after everything that was asked for before. */
  run(task) {
    const result = this.#queue.then(task);
    this.#queue = result.catch(() => {});
    return result;
  }

  /** Something in the app has changed, perhaps the text. */
  changed() {
    if (this.#isClean()) return;
    this.#waiting = true;
    this.emit('change');
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.flush(), PAUSE);
  }

  /** Save now. @param {boolean} [always] also a text that is as it came @returns {Promise<boolean>} whether it is saved */
  flush(always = false) {
    clearTimeout(this.#timer);
    const doc = this.#doc, now = this.#now();
    return this.run(async () => {
      try {
        if ((now.text !== doc.text || now.graphs !== doc.graphs) || (always && !doc.path)) await this.#write(doc, now);
        this.problem = null;
        return true;
      } catch (error) {
        this.problem = `Not saved. ${error.message}`;
        this.report(this.problem);
        return false;
      } finally {
        if (doc === this.#doc) this.#waiting = !this.#isClean();
        this.emit('change');
      }
    });
  }

  async #write(doc, now) {
    const content = { text: now.text, graphs: now.figures };
    if (doc.path) {
      const { path, changed } = await this.files.save(doc.path, { ...content, before: doc.disk });
      if (changed) {
        const name = doc.path.replace(/^.*\//, '').replace(/\.[^.]*$/, ''), parts = doc.path.split('/').slice(0, -1);
        const folder = (parts.at(-1) === name ? parts.slice(0, -1) : parts).join('/');
        doc.path = await this.files.create({ folder: changed === 'gone' ? '' : folder, name: changed === 'gone' ? name : `${name} (from MathLab)`, ...content });
        this.report(changed === 'gone' ? `“${name}” was not in its place any more, so it is saved again.` : `Another program changed “${name}” too. Your version is saved beside it as “${name} (from MathLab)”.`);
      } else doc.path = path;
    } else doc.path = await this.files.create({ name: titleOf(now.text), ...content });
    Object.assign(doc, { text: now.text, graphs: now.graphs, disk: now.text });
  }

  /** Take what the tab shows as the start of a document that has no file yet. */
  #lay(path = null, disk) {
    clearTimeout(this.#timer);
    const { text, graphs } = this.#now();
    this.#doc = { path, text, graphs, disk };
    this.#waiting = false;
    this.problem = null;
    this.emit('change');
  }

  /** Show a document. The one that lies open is saved first. */
  async open(path) {
    if (!(await this.flush()) || this.problem) throw new Error(this.problem);
    return this.run(() => this.#open(path));
  }
  async #open(path) {
    const content = await this.files.read(path);
    if (!content) throw new Error('This document is not in the library any more.');
    if (content.text.length > MAX_TEXT) throw new Error('This text is too long to edit here.');
    this.latex().open({ share: this.latex().save().share, text: content.text, figures: content.graphs });
    this.#lay(path, content.text);
    await this.#surroundings();
  }
  /** What lies beside the text: its page and other files. */
  async #surroundings() {
    const doc = this.#doc;
    const [pdf, { items }] = await Promise.all([this.files.readPdf(doc.path), this.files.list()]);
    if (doc !== this.#doc) return;
    await this.#reserve();
    const item = items.find(({ path }) => path === doc.path);
    if (pdf) await this.latex().showPdf(pdf, item?.pdf < item?.text).catch(() => {}); // a PDF that cannot be read is no reason not to write
  }
  async #reserve() {
    const own = new Set(this.#now().figures.map(({ name }) => name));
    const beside = await this.files.extras(this.path).catch(() => []);
    this.latex().avoid(beside.map(([name]) => name).filter((name) => !own.has(name.replace(/\.[^.]*$/, ''))));
  }

  /** Start a document with this name and text. */
  async start(name, text, folder = '') {
    if (!(await this.flush()) || this.problem) throw new Error(this.problem);
    return this.run(async () => this.#open(await this.files.create({ folder, name, text })));
  }

  /** After a whole project was opened: is its text a document of the library? At the start of the app the file on the disk counts. */
  adopt(path, { session = false } = {}) {
    this.#lay();
    const doc = this.#doc;
    if (typeof path !== 'string') return Promise.resolve();
    return this.run(async () => {
      const content = await this.files.read(path).catch(() => null);
      if (!content || doc !== this.#doc) return;
      if (content.text === doc.text) { Object.assign(doc, { path, disk: content.text }); this.emit('change'); await this.#surroundings(); } else if (session) await this.#open(path);
    });
  }

  /** A compile begins. @returns {Promise<(made: {pdf: Uint8Array, files: [string, any][]}) => Promise<void>>} what keeps its page */
  async begin() {
    const doc = this.#doc;
    if (!(await this.flush(true))) return async () => {};
    const at = Date.now() + 1;
    return (made) => this.run(async () => { if (doc.path) await this.files.saveOutput(doc.path, { ...made, at }); });
  }
  extras() { return this.path ? this.files.extras(this.path) : Promise.resolve([]); }

  /** Something in the folder changed, through this app or another program. */
  look() {
    return this.run(async () => {
      const doc = this.#doc;
      if (!doc.path) return;
      let content = await this.files.read(doc.path);
      if (!content) { await wait(500); content = await this.files.read(doc.path); } // some editors replace a file in two steps
      if (doc !== this.#doc) return;
      if (!content) {
        const { name } = this;
        doc.path = null;
        this.report(`“${name}” was moved or deleted outside MathLab. Your next change saves it as a new document.`);
        this.emit('change');
      } else if (content.text !== doc.disk && this.#isClean()) {
        this.latex().open({ ...this.latex().save(), text: content.text, figures: content.graphs });
        this.#lay(doc.path, content.text);
        await this.#surroundings();
        this.report(`Another program changed “${this.name}”. This is the new text.`);
      }
    });
  }

  /** Rename or move a document or folder, which may be or hold the open one. @returns {Promise<string>} */
  async move(path, target) {
    await this.flush();
    return this.run(async () => {
      const next = await this.files.move(path, target);
      const { path: open } = this.#doc;
      if (open === path) this.#doc.path = next; else if (open?.startsWith(`${path}/`)) this.#doc.path = next + open.slice(path.length);
      this.emit('change');
      return next;
    });
  }

  /** @param {string} blank the text to show when the open document is deleted */
  async remove(path, blank) {
    await this.flush();
    return this.run(async () => {
      await this.files.remove(path);
      const { path: open } = this.#doc;
      if (open === path || open?.startsWith(`${path}/`)) { this.latex().open({ text: blank }); this.#lay(); }
    });
  }

  /** Another folder is the library now. */
  leave() { this.#lay(); }
}
