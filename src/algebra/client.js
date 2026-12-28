/** The page's side of the algebra worker: one promise for each problem. */
import { Emitter } from '../core/emitter.js';

/** Emits 'state' with 'off', 'loading' or 'ready'. */
export class Solver extends Emitter {
  #worker = null;
  #waiting = new Map(); // id -> { resolve, reject }
  #next = 1;
  state = 'off';

  #become(state) { this.state = state; this.emit('state', state); }

  /** Load the engine ahead of the first problem. */
  warm() {
    if (this.#worker) return;
    this.#worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    this.#worker.onmessage = ({ data }) => {
      if (data.type === 'ready') this.#become('ready');
      else if (data.type === 'broken') this.#end(data.message);
      else {
        this.#waiting.get(data.id)?.resolve(data.result);
        this.#waiting.delete(data.id);
      }
    };
    this.#worker.onerror = () => this.#end(this.state === 'ready' ? 'The algebra engine stopped unexpectedly. It starts again with the next problem.' : 'The algebra engine could not be loaded. Check the connection and try again.');
    this.#become('loading');
  }

  /** @returns {Promise<object>} what run() in solver.py answers */
  solve(problem) {
    this.warm();
    const id = this.#next++;
    return new Promise((resolve, reject) => {
      this.#waiting.set(id, { resolve, reject });
      this.#worker.postMessage({ id, problem });
    });
  }

  /** Give up on everything that is still running. */
  stop() { this.#end('Stopped.'); this.warm(); }

  #end(message) {
    this.#worker?.terminate();
    this.#worker = null;
    for (const { reject } of this.#waiting.values()) reject(new Error(message));
    this.#waiting.clear();
    this.#become('off');
  }
}
