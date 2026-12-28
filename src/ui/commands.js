/**
 * Every action is a command. Menus, keyboard shortcuts and the searchable list are three ways to reach
 * the same entries, so they cannot disagree about what exists or when it is available.
 *
 * A command with a `tool` exists only while that tool is the active one, so that F can fit the view of whichever it is.
 *
 * @typedef {{id: string, title: string, group: string, tool?: string, keys?: string[], about?: string,
 *   enabled?: () => boolean, checked?: () => boolean, run: () => any}} Command
 */
const isMac = /Mac|iP(hone|ad)/.test(globalThis.navigator?.platform ?? '');

/**
 * The name of a key press as commands spell it, such as 'Mod+Shift+Z'. With Alt a Mac types another character, for
 * example ¡ for 1, so there the place of the key on the keyboard counts.
 */
export function keyName({ key, code, altKey, ctrlKey, metaKey, shiftKey }) {
  const plain = altKey ? /^(?:Digit|Numpad|Key)(.)$/.exec(code)?.[1] ?? key : key;
  return `${ctrlKey || metaKey ? 'Mod+' : ''}${altKey ? 'Alt+' : ''}${shiftKey ? 'Shift+' : ''}${plain.length === 1 ? plain.toUpperCase() : plain}`;
}

export class Commands {
  #commands = new Map();

  /** @param {() => string} activeTool */
  constructor(onError, activeTool) {
    this.onError = onError;
    this.activeTool = activeTool;
    addEventListener('keydown', (event) => this.#key(event));
  }

  /** @param {Command} command */
  add(command) { this.#commands.set(command.id, command); }
  get(id) { return this.#commands.get(id); }
  all() { return [...this.#commands.values()]; }
  applies(command) { return !command.tool || command.tool === this.activeTool(); }
  enabled(id) { const command = this.get(id); return this.applies(command) && (command.enabled?.() ?? true); }

  async run(id) {
    if (!this.enabled(id)) return;
    try { await this.get(id).run(); } catch (error) { this.onError(error); }
  }

  #key(event) {
    if (event.defaultPrevented || event.isComposing) return;
    const modifier = event.ctrlKey || event.metaKey;
    const typing = event.target.closest?.('input:not([type=range]):not([type=checkbox]), textarea, select, [contenteditable=true], [data-keys=own]');
    // Single keys belong to the text field, dialog or menu in use. Escape, for example, then closes a menu and nothing else.
    if (!modifier && ((typing && !event.altKey) || document.querySelector('dialog[open], :popover-open'))) return;
    if (event.altKey && modifier) return;
    // An editor with its own history undoes its own typing.
    if (modifier && typing?.closest('[data-keys=own]') && /^[zyd]$/i.test(event.key)) return;
    const pressed = keyName(event);
    // One key can mean different things in different tabs, so a command that is of use now goes first.
    const all = this.all().filter((each) => each.keys?.includes(pressed) && this.applies(each));
    const command = all.find(({ id }) => this.enabled(id)) ?? all[0];
    if (!command) return;
    event.preventDefault();
    this.ran?.(command.id);
    this.run(command.id);
  }
}

export const shortcutText = (command) => command.keys?.[0]
  .replace('Mod+', isMac ? '⌘' : 'Ctrl ').replace('Alt+', isMac ? '⌥' : 'Alt ').replace('Shift+', isMac ? '⇧' : 'Shift ').replace('Delete', 'Del') ?? '';
