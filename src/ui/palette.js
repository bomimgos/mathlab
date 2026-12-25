/** The searchable command list. */
import { shortcutText } from './commands.js';
import { h } from './dom.js';

export function createPalette(commands) {
  const input = h('input', { type: 'text', placeholder: 'Search commands and examples', 'aria-label': 'Search commands', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'palette-list', autocomplete: 'off', spellcheck: 'false' });
  const list = h('ul', { id: 'palette-list', role: 'listbox' });
  const dialog = h('dialog', { class: 'palette', 'aria-label': 'Commands' }, input, list);
  let matches = [];
  let active = 0;

  const run = (command) => { dialog.close(); commands.run(command.id); };

  function draw() {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    matches = commands.all().filter(({ id, title, group }) =>
      id !== 'app.commands' && commands.enabled(id) && words.every((word) => `${group} ${title}`.toLowerCase().includes(word)));
    active = Math.min(active, Math.max(0, matches.length - 1));
    list.replaceChildren(...matches.map((command, index) => h('li', {
      id: `palette-${index}`, role: 'option', 'aria-selected': String(index === active),
      onclick: () => run(command),
      onpointermove: () => { if (active !== index) { active = index; mark(); } },
    }, h('span', { class: 'group' }, command.group), h('span', {}, command.title), h('kbd', {}, shortcutText(command)))));
    if (!matches.length) list.append(h('li', { class: 'none' }, 'No matching command'));
    mark();
  }

  function mark() {
    [...list.children].forEach((item, index) => { if (matches.length) item.setAttribute('aria-selected', String(index === active)); });
    if (matches.length) {
      input.setAttribute('aria-activedescendant', `palette-${active}`);
      list.children[active].scrollIntoView({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
  }

  input.addEventListener('input', () => { active = 0; draw(); });
  input.addEventListener('keydown', (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && matches.length) {
      event.preventDefault();
      active = (active + step + matches.length) % matches.length;
      mark();
    } else if (event.key === 'Enter' && matches[active]) {
      event.preventDefault();
      run(matches[active]);
    }
  });
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });

  return {
    element: dialog,
    open() {
      if (dialog.open) return;
      input.value = '';
      active = 0;
      dialog.showModal();
      draw();
    },
  };
}
