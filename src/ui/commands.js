/**
 * Every action is a command. Menus, keyboard shortcuts and the searchable list are three ways to reach
 * the same entries, so they cannot disagree about what exists or when it is available.
 *
 * @typedef {{id: string, title: string, group: string, keys?: string[], about?: string,
 *   enabled?: () => boolean, checked?: () => boolean, run: () => any}} Command
 */
const isMac = /Mac|iP(hone|ad)/.test(navigator.platform);

export class Commands {
  #commands = new Map();

  constructor(onError) {
    this.onError = onError;
    addEventListener('keydown', (event) => this.#key(event));
  }

  /** @param {Command} command */
  add(command) { this.#commands.set(command.id, command); }
  get(id) { return this.#commands.get(id); }
  all() { return [...this.#commands.values()]; }
  enabled(id) { return this.get(id).enabled?.() ?? true; }

  async run(id) {
    if (!this.enabled(id)) return;
    try { await this.get(id).run(); } catch (error) { this.onError(error); }
  }

  #key(event) {
    if (event.defaultPrevented || event.isComposing) return;
    const modifier = event.ctrlKey || event.metaKey;
    const typing = event.target.closest?.('input:not([type=range]):not([type=checkbox]), textarea, select');
    // Single keys belong to the text field, dialog or menu in use. Escape, for example, then closes a menu and nothing else.
    if (!modifier && (typing || document.querySelector('dialog[open], :popover-open'))) return;
    if (event.altKey) return;
    const pressed = `${modifier ? 'Mod+' : ''}${event.shiftKey ? 'Shift+' : ''}${event.key.length === 1 ? event.key.toUpperCase() : event.key}`;
    const command = this.all().find(({ keys }) => keys?.includes(pressed));
    if (!command) return;
    event.preventDefault();
    this.run(command.id);
  }
}

export const shortcutText = (command) => command.keys?.[0]
  .replace('Mod+', isMac ? '⌘' : 'Ctrl ').replace('Shift+', isMac ? '⇧' : 'Shift ').replace('Delete', 'Del') ?? '';
