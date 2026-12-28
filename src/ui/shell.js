/** The window layout: top bar with menus, side panels and status line around the viewport. */
import { shortcutText } from './commands.js';
import { h } from './dom.js';

export function createShell({ root, commands, outliner, inspector, gizmo, palette, looks }) {
  const viewport = h('main', { class: 'viewport', 'aria-label': '3D view' });
  const hover = h('span', { class: 'hover' });
  const message = h('span', { class: 'message', role: 'status' });
  const stats = h('span', { class: 'stats' });

  const button = (id, text, extra = {}) => h('button', { type: 'button', 'data-command': id, onclick: () => commands.run(id), ...extra }, text);

  /** A menu lists the commands of one group. The popover attribute gives dismissal and Escape for free. */
  function menu(title, group) {
    const list = h('div', { popover: 'auto', class: 'menu', role: 'menu' });
    const opener = h('button', { type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, title);
    opener.popoverTargetElement = list;
    list.addEventListener('beforetoggle', (event) => {
      opener.ariaExpanded = String(event.newState === 'open');
      if (event.newState !== 'open') return;
      list.replaceChildren(...commands.all().filter((command) => command.group === group).map((command) => h('button', {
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

  const header = h('header', { class: 'topbar' },
    h('h1', {}, 'MathLab'),
    h('nav', { 'aria-label': 'Menus' }, menu('File', 'File'), menu('Add', 'Add'), menu('Examples', 'Example'), menu('View', 'View')),
    h('div', { class: 'tools' }, button('edit.undo', 'Undo'), button('edit.redo', 'Redo'),
      button('view.appearance', 'Appearance', { class: 'wide' }), button('app.commands', 'Search', { class: 'search' })));
  const left = h('aside', { class: 'panel left', 'aria-label': 'Objects and measurements' }, outliner, inspector.readings);
  const right = h('aside', { class: 'panel right', 'aria-label': 'Properties' }, inspector.element);
  const footer = h('footer', { class: 'status' },
    button('view.objects', 'Objects', { class: 'narrow' }), button('view.properties', 'Properties', { class: 'narrow' }),
    hover, message, stats);
  viewport.append(gizmo);
  root.append(viewport, header, left, right, footer, looks, palette);

  let timer;
  return {
    viewport,
    setHover(text) { hover.textContent = text; },
    setStats(text) { if (stats.textContent !== text) stats.textContent = text; },
    /** A short message in the status line. */
    report(text) {
      message.textContent = text;
      clearTimeout(timer);
      timer = setTimeout(() => { message.textContent = ''; }, 6000);
    },
    togglePanel(side) {
      root.classList.toggle(`toggle-${side}`);
      // On a narrow screen the panels share one place, so opening one closes the other.
      if (matchMedia('(max-width: 820px)').matches) root.classList.remove(`toggle-${side === 'left' ? 'right' : 'left'}`);
    },
    refresh() {
      for (const element of header.querySelectorAll('[data-command]')) {
        const command = commands.get(element.dataset.command);
        element.disabled = !commands.enabled(command.id);
        element.title = [command.describe?.() ?? command.title, shortcutText(command)].filter(Boolean).join('  ');
      }
    },
  };
}
