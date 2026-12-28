/**
 * The window: a bar with tabs and menus, the panes of the tools in the middle, their panels at the sides, and a status line.
 *
 * A tool is { id, title, pane, left, leftTitle?, right?, onShown?, onArranged? }. In One mode the chosen tool fills the
 * middle. In Split there are two panes side by side, and the tabs choose the tool of the active one. The panels always
 * belong to the active tool. Every pane stays in the page all the time, hidden or not, so that changing tabs neither
 * loses a scroll position nor starts a 3D view again.
 */
import { Emitter } from '../core/emitter.js';
import { shortcutText } from './commands.js';
import { h } from './dom.js';

const narrow = matchMedia('(max-width: 820px)');

/** Emits 'arranged' after any change of what is where. */
export class Shell extends Emitter {
  #tools = new Map();
  #state = { split: false, panes: [], active: 0, share: 0.5, hidden: [] }; // `hidden`: the side panels that are put away
  #cover = null; // something laid over one pane, such as a compiled page
  #timer = null;

  constructor({ root, commands, floating }) {
    super();
    this.root = root;
    this.commands = commands;
    this.stage = h('main', { class: 'stage' });
    this.left = h('aside', { class: 'panel left', 'aria-label': 'Objects and measurements' });
    this.right = h('aside', { class: 'panel right', 'aria-label': 'Properties' });
    this.tabs = h('div', { class: 'tool-tabs', role: 'tablist', 'aria-label': 'Tools' });
    this.modes = h('div', { class: 'modes', role: 'group', 'aria-label': 'Layout' },
      h('button', { type: 'button', onclick: () => this.setSplit(false) }, 'One'),
      h('button', { type: 'button', onclick: () => this.setSplit(true) }, 'Split'));
    this.hover = h('span', { class: 'hover' });
    this.message = h('span', { class: 'message', role: 'status' });
    this.stats = h('span', { class: 'stats' });
    this.divider = h('div', { class: 'divider', role: 'separator', tabindex: '0', 'aria-orientation': 'vertical', 'aria-label': 'Resize the two halves' });
    this.heads = [0, 1].map((slot) => h('header', { class: 'pane-head', hidden: true }, h('span', {}), h('button', { type: 'button', title: 'Close this half', 'aria-label': 'Close this half', onclick: () => this.#close(slot) }, '×')));
    this.coverHead = h('header', { class: 'pane-head cover-head', hidden: true });

    const button = (id, text, extra = {}) => h('button', { type: 'button', 'data-command': id, onclick: () => commands.run(id), ...extra }, text);
    // Present in tabs whose picture can go into the text.
    this.send = h('button', { type: 'button', class: 'send', onclick: () => commands.run(`${this.active.id}.insert`) }, 'Insert in LaTeX');
    this.header = h('header', { class: 'topbar' },
      h('h1', {}, 'MathLab'), this.tabs, this.modes,
      h('nav', { 'aria-label': 'Menus' }, ['File', 'Add', 'Examples', 'View', 'Text'].flatMap((title) => this.#menu(title))),
      h('div', { class: 'tools' }, this.send, button('edit.undo', 'Undo'), button('edit.redo', 'Redo'),
        button('view.appearance', 'Appearance', { class: 'wide' }), button('app.commands', 'Search', { class: 'search' })));
    this.leftButton = button('view.objects', 'Objects', { class: 'narrow' });
    this.rightButton = button('view.properties', 'Properties', { class: 'narrow' });
    const footer = h('footer', { class: 'status' },
      this.leftButton, this.rightButton,
      this.hover, this.message, this.stats);
    // Always in the same place at the edge of its panel, so a panel that is put away can be brought back.
    this.handles = ['left', 'right'].map((side) => h('button', { type: 'button', class: `handle ${side}-handle`, onclick: () => this.#pressHandle(side) }));
    this.stage.append(...this.heads, this.divider, this.coverHead);
    root.append(this.stage, this.header, this.left, this.right, ...this.handles, footer, ...floating);
    this.#resizing();
    // On a small screen there is room for one tool at a time.
    narrow.addEventListener('change', () => { this.#showPanels(); this.uncover(); this.arrange(); });
  }

  add(tool) {
    this.#tools.set(tool.id, tool);
    tool.pane.classList.add('pane');
    tool.pane.hidden = true;
    this.stage.append(tool.pane);
    tool.pane.addEventListener('pointerdown', () => this.#activate(tool.id), true);
    tool.pane.addEventListener('focusin', () => this.#activate(tool.id));
    this.tabs.append(h('button', { type: 'button', role: 'tab', 'data-tool': tool.id, 'data-command': `tab.${tool.id}`, onclick: () => this.open(tool.id) }, tool.title));
    if (!this.#state.panes.length) this.#state.panes = [tool.id, tool.id];
  }

  get split() { return this.#state.split && !narrow.matches; }
  get active() { return this.#tools.get(this.#state.panes[this.split ? this.#state.active : 0]); }
  /** Ids of the tools in view, from left to right. */
  get visible() { return this.split ? [...this.#state.panes] : [this.active.id]; }

  save() { return structuredClone(this.#state); }

  /** Put panels away or bring them back. On a narrow screen they start away, and are not remembered. */
  #showPanels() {
    for (const side of ['left', 'right']) this.root.classList.toggle(`toggle-${side}`, !narrow.matches && this.#state.hidden.includes(side));
    this.#showHandles();
  }

  isHidden(side) { return this.#state.hidden.includes(side); }

  /** Whether nothing is left of what a handle belongs to. In a split the left one stands for the whole column with both panels. */
  #isAway(side) {
    const { classList } = this.root;
    return classList.contains(`toggle-${side}`) && (!this.split || classList.contains('no-right') || classList.contains('toggle-right'));
  }

  #showHandles() {
    this.handles.forEach((handle, i) => {
      const side = ['left', 'right'][i], away = this.#isAway(side);
      handle.classList.toggle('away', away);
      handle.textContent = away === (side === 'left') ? '›' : '‹';
      handle.ariaLabel = `${away ? 'Show' : 'Minimise'} the ${side} panel`;
      handle.title = `${handle.ariaLabel}  ${side === 'left' ? '[' : ']'}`;
      handle.ariaExpanded = String(!away);
    });
  }

  restore(saved) {
    const known = [...this.#tools.keys()];
    const panes = Array.isArray(saved?.panes) && saved.panes.length === 2 && saved.panes.every((id) => known.includes(id)) ? saved.panes : null;
    if (panes) {
      this.#state = {
        panes, split: saved.split === true && panes[0] !== panes[1], active: saved.active === 1 && saved.split === true ? 1 : 0,
        share: Number.isFinite(saved.share) ? Math.max(0.2, Math.min(0.8, saved.share)) : 0.5,
        hidden: ['left', 'right'].filter((side) => Array.isArray(saved.hidden) && saved.hidden.includes(side)),
      };
    }
    this.#showPanels();
    this.arrange();
  }

  /** Bring a tool to the front: in its own pane when it is in view, otherwise in the active one. */
  open(id) {
    this.uncover();
    const { panes } = this.#state;
    const at = panes.indexOf(id);
    if (this.split && at >= 0) this.#state.active = at;
    else panes[this.split ? this.#state.active : 0] = id;
    this.arrange();
  }

  setSplit(split) {
    if (split === this.#state.split && split === this.split) return;
    this.uncover();
    const { panes } = this.#state;
    if (split) {
      if (panes[0] === panes[1]) panes[1] = [...this.#tools.keys()].find((id) => id !== panes[0]);
      this.#state.active = 0;
    } else panes[0] = panes[this.#state.active];
    this.#state.split = split;
    if (!split) this.#state.active = 0;
    this.arrange();
  }

  /**
   * Lay something over the half beside a tool, or over the tool itself where there is only one pane.
   * @param {{element: HTMLElement, title: string, beside: string, onClose?: () => void}} cover
   */
  cover({ element, title, beside, onClose }) {
    this.uncover();
    const slot = this.split ? 1 - Math.max(0, this.#state.panes.indexOf(beside)) : 0;
    const below = this.#tools.get(this.split ? this.#state.panes[slot] : beside);
    this.#cover = { element, slot, onClose };
    element.classList.add('cover');
    this.stage.append(element);
    this.coverHead.replaceChildren(h('span', {}, title), h('button', { type: 'button', onclick: () => this.uncover() }, `Back to ${below.title}`));
    this.arrange();
  }

  get covered() { return this.#cover !== null; }

  uncover() {
    if (!this.#cover) return;
    const { element, onClose } = this.#cover;
    this.#cover = null;
    element.classList.remove('cover');
    element.remove();
    onClose?.();
    this.arrange();
  }

  #close(slot) {
    this.#state.active = 1 - slot;
    this.setSplit(false);
  }

  #activate(id) {
    if (!this.split || this.active.id === id) return;
    this.#state.active = this.#state.panes.indexOf(id);
    this.arrange();
  }

  /** Put everything where the state says. */
  arrange() {
    const { split } = this, { panes, share } = this.#state, { active } = this;
    const half = (slot) => (split ? (slot ? { left: `${share * 100}%`, right: '0' } : { left: '0', right: `${(1 - share) * 100}%` }) : { left: '0', right: '0' });
    this.root.classList.toggle('split', split);
    this.root.classList.toggle('no-right', !active.right);
    this.root.classList.toggle('no-left', !active.left);
    this.root.dataset.tool = active.id;
    for (const tool of this.#tools.values()) {
      const slot = split ? panes.indexOf(tool.id) : tool === active ? 0 : -1;
      const wasHidden = tool.pane.hidden;
      tool.pane.hidden = slot < 0;
      if (slot >= 0) Object.assign(tool.pane.style, half(slot));
      if (slot >= 0 && wasHidden) tool.onShown?.();
    }
    this.heads.forEach((head, slot) => {
      head.hidden = !split;
      Object.assign(head.style, half(slot));
      head.firstChild.textContent = this.#tools.get(panes[slot]).title;
      head.classList.toggle('active', panes[slot] === active.id);
    });
    this.divider.hidden = !split;
    this.divider.style.left = `${share * 100}%`;
    this.divider.ariaValueNow = String(Math.round(share * 100));
    this.coverHead.hidden = !this.#cover;
    if (this.#cover) for (const element of [this.coverHead, this.#cover.element]) Object.assign(element.style, half(this.#cover.slot));
    for (const [side, content] of [[this.left, active.left], [this.right, active.right]]) {
      const wanted = [content ?? []].flat();
      if (wanted.length !== side.children.length || wanted.some((element, i) => side.children[i] !== element)) side.replaceChildren(...wanted);
    }
    this.#showHandles();
    this.leftButton.textContent = active.leftTitle ?? 'Objects';
    for (const tab of this.tabs.children) {
      tab.ariaSelected = String(tab.dataset.tool === active.id);
      tab.classList.toggle('shown', split && panes.includes(tab.dataset.tool));
    }
    [...this.modes.children].forEach((mode, i) => { mode.ariaPressed = String(Boolean(i) === split); });
    for (const tool of this.#tools.values()) if (!tool.pane.hidden) tool.onArranged?.({ split });
    this.setHover('');
    this.refresh();
    this.emit('arranged');
  }

  #resizing() {
    const set = (share) => { this.#state.share = Math.max(0.2, Math.min(0.8, share)); this.arrange(); };
    this.divider.addEventListener('pointerdown', (event) => { this.divider.setPointerCapture(event.pointerId); event.preventDefault(); });
    this.divider.addEventListener('pointermove', (event) => {
      if (!this.divider.hasPointerCapture(event.pointerId)) return;
      const box = this.stage.getBoundingClientRect();
      set((event.clientX - box.left) / box.width);
    });
    this.divider.addEventListener('dblclick', () => set(0.5));
    this.divider.addEventListener('keydown', (event) => {
      const step = { ArrowLeft: -0.05, ArrowRight: 0.05 }[event.key];
      if (step) { event.preventDefault(); set(this.#state.share + step); }
    });
  }

  /** A menu lists the commands of one group. The popover attribute gives dismissal and Escape for free. */
  #menu(title) {
    const { commands } = this;
    const list = h('div', { popover: 'auto', class: 'menu', role: 'menu' });
    const opener = h('button', { type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'data-menu': title }, title);
    opener.popoverTargetElement = list;
    list.addEventListener('beforetoggle', (event) => {
      opener.ariaExpanded = String(event.newState === 'open');
      if (event.newState !== 'open') return;
      list.replaceChildren(...commands.all().filter((command) => command.group === title && commands.applies(command)).map((command) => h('button', {
        type: 'button', role: command.checked ? 'menuitemcheckbox' : 'menuitem', 'aria-checked': command.checked && String(command.checked()),
        disabled: !commands.enabled(command.id),
        onclick: () => { list.hidePopover(); commands.run(command.id); },
      }, h('span', { class: 'item' }, command.title, command.about && h('small', {}, command.about)), h('kbd', {}, shortcutText(command)))));
      const box = opener.getBoundingClientRect();
      list.style.top = `${box.bottom + 4}px`;
      list.style.left = `${Math.max(8, Math.min(box.left, innerWidth - 336))}px`;
    });
    list.addEventListener('toggle', (event) => { if (event.newState === 'open') list.querySelector('button:enabled')?.focus(); });
    list.addEventListener('keydown', (event) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const items = [...list.querySelectorAll('button:enabled')];
      items[(items.indexOf(document.activeElement) + step + items.length) % items.length]?.focus();
    });
    return [opener, list];
  }

  setHover(text) { this.hover.textContent = text; }
  setStats(text) { if (this.stats.textContent !== text) this.stats.textContent = text; }

  /** A short message in the status line. */
  report(text) {
    this.message.textContent = text;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => { this.message.textContent = ''; }, 6000);
  }

  #pressHandle(side) {
    if (!this.split) { this.togglePanel(side); return; }
    this.#state.hidden = this.#isAway(side) ? [] : ['left', 'right'];
    this.#showPanels();
    this.emit('arranged');
  }

  togglePanel(side) {
    if (narrow.matches) {
      // Here the panels share one place, so opening one closes the other.
      this.root.classList.toggle(`toggle-${side}`);
      this.root.classList.remove(`toggle-${side === 'left' ? 'right' : 'left'}`);
      return;
    }
    const { hidden } = this.#state;
    this.#state.hidden = hidden.includes(side) ? hidden.filter((each) => each !== side) : [...hidden, side];
    this.#showPanels();
    this.emit('arranged');
  }

  refresh() {
    if (!this.active) return; // the tools are still being made
    const { commands } = this;
    for (const element of this.root.querySelectorAll(':scope > header [data-command]')) {
      const command = commands.get(element.dataset.command);
      if (!command) continue;
      element.disabled = !commands.enabled(command.id);
      element.title = [command.describe?.() ?? command.title, shortcutText(command)].filter(Boolean).join('  ');
    }
    this.send.hidden = !commands.get(`${this.active.id}.insert`);
    this.rightButton.hidden = !this.active.right;
    for (const opener of this.header.querySelectorAll('[data-menu]')) {
      opener.hidden = !commands.all().some((command) => command.group === opener.dataset.menu && commands.applies(command));
    }
  }
}
