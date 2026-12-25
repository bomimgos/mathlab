import { Emitter } from './emitter.js';

/** The selected object. Clears itself when that object is removed. */
export class Selection extends Emitter {
  id = null;

  constructor(document) {
    super();
    document.on('change', () => { if (this.id !== null && !document.has(this.id)) this.set(null); });
  }

  set(id) {
    if (this.id === id) return;
    this.id = id;
    this.emit('change', id);
  }
}
