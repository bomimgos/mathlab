/**
 * How everything looks, as chosen in the Appearance window. It belongs to the app and not to a document: it is
 * remembered in the browser, and opening a file does not change it.
 */
import { Emitter } from './emitter.js';
import { COLOR_SETS, ENVIRONMENTS, LIGHTS, SIGN_GRADIENTS, STRENGTH_GRADIENTS, SURFACE_PAINTS, THEMES } from './looks.js';

/** Every choice with its possible answers. The first one is the starting value. */
const CHOICES = { colors: COLOR_SETS, strength: STRENGTH_GRADIENTS, sign: SIGN_GRADIENTS, surfaces: SURFACE_PAINTS, environment: ENVIRONMENTS, light: LIGHTS, theme: THEMES };
const START = Object.fromEntries(Object.entries(CHOICES).map(([name, list]) => [name, list[0].id]));
const isColor = (x) => typeof x === 'string' && /^#[0-9a-f]{6}$/.test(x);

/** Emits 'change' with { name, before }, where `before` holds the object colours that were in use. */
export class Appearance extends Emitter {
  #state = { ...START, custom: null };

  /** The chosen entry of looks.js, for example `get('light').amounts`. */
  get(name) {
    if (name === 'colors' && this.#state.custom) {
      const base = COLOR_SETS.find(({ id }) => id === this.#state.colors);
      return { id: 'custom', name: 'Custom', objects: this.#state.custom, hues: [...this.#state.custom, ...base.hues].slice(0, 10) };
    }
    return CHOICES[name].find(({ id }) => id === this.#state[name]);
  }

  choose(name, id) {
    if (!CHOICES[name].some((entry) => entry.id === id)) throw new Error(`There is no ${name} called ${id}`);
    const before = this.get('colors').objects;
    if (name === 'colors') this.#state.custom = null;
    // A background that came with the last theme goes with it. One that was picked for itself stays.
    if (name === 'theme' && this.#state.environment === this.get('theme').environment) this.#state.environment = THEMES.find((theme) => theme.id === id).environment;
    this.#state[name] = id;
    this.emit('change', { name, before });
  }

  /** Change one colour of the set in use, which makes it a set of the person's own. */
  setColor(index, color) {
    const before = this.get('colors').objects;
    if (!isColor(color) || !(index in before)) throw new Error('Not a colour of this set');
    this.#state.custom = before.map((each, i) => (i === index ? color : each));
    this.emit('change', { name: 'colors', before });
  }

  reset() { for (const [name, id] of Object.entries(START)) if (this.get(name).id !== id) this.choose(name, id); }

  toText() { return JSON.stringify(this.#state); }

  /** Take over what was remembered. Anything unknown, perhaps from another version, keeps its starting value. */
  restore(text) {
    let saved;
    try { saved = JSON.parse(text); } catch { return; }
    for (const [name, list] of Object.entries(CHOICES)) if (list.some(({ id }) => id === saved?.[name])) this.#state[name] = saved[name];
    const { custom } = saved ?? {};
    if (Array.isArray(custom) && custom.length === COLOR_SETS[0].objects.length && custom.every(isColor)) this.#state.custom = custom;
  }
}

/**
 * The colour that takes the place of another when the set changes. Colours that belong to no set were chosen by hand,
 * or are meant to be neutral, and stay.
 * @param {string[][]} from sets the colour may come from, the likeliest first
 */
export function translated(color, from, to) {
  for (const colors of from) {
    const index = colors.indexOf(color);
    if (index >= 0) return to[index];
  }
  return color;
}

/** Give all objects the colours of a new set, as one undo step. */
export function recolor(document, before, to, options) {
  const from = [before, ...COLOR_SETS.map(({ objects }) => objects)];
  const changes = document.all().flatMap(({ id, props }) => {
    const color = props.color && translated(props.color, from, to);
    return color === props.color ? [] : [[id, color]];
  });
  if (changes.length) document.transact('Change colours', (edit) => changes.forEach(([id, color]) => edit.setProps(id, { color })), options);
}
