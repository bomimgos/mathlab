/** The page's side of the LaTeX worker. */
import { Emitter } from '../core/emitter.js';

const SIZE = 36_832_934; // bytes of the two packed files, for the progress bar

/** Emits 'progress' with { stage: 'download' | 'start' | 'typeset', done }. */
export class Compiler extends Emitter {
  #worker = null;
  #waiting = new Map();
  #next = 1;

  /** Load the engine ahead of the first page. */
  warm() {
    if (this.#worker) return;
    const base = new URL('../../vendor/tex/', import.meta.url).href;
    this.#worker = new Worker(new URL('./worker.js', import.meta.url));
    this.#worker.onmessage = ({ data }) => {
      if (data.type === 'progress') this.emit('progress', data);
      else if (data.type === 'ready') this.emit('progress', { stage: 'ready' });
      else if (data.type === 'done') { this.#waiting.get(data.id)?.resolve(data); this.#waiting.delete(data.id); } else this.#end(data.message);
    };
    this.#worker.onerror = () => this.#end('The LaTeX engine could not be loaded. Check the connection and try again.');
    this.#worker.postMessage({ type: 'load', base, bytes: SIZE });
  }

  /** @param {[string, string | Uint8Array][]} files  @returns {Promise<{pdf: Uint8Array | null, log: string}>} */
  compile(files) {
    this.warm();
    const id = this.#next++;
    return new Promise((resolve, reject) => {
      this.#waiting.set(id, { resolve, reject });
      this.#worker.postMessage({ type: 'compile', id, files });
    });
  }

  /** A text can run forever, for example with a macro that calls itself. */
  stop() { this.#end('Stopped.'); this.warm(); }

  #end(message) {
    this.#worker?.terminate();
    this.#worker = null;
    for (const { reject } of this.#waiting.values()) reject(new Error(message));
    this.#waiting.clear();
    this.emit('progress', { stage: 'off' });
  }
}
