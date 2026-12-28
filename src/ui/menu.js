/** A button that opens a short list. The popover attribute gives dismissal and Escape for free. */
import { h } from './dom.js';

/** @param {() => {title: string, hint?: string, run: () => void, disabled?: boolean, label?: Node}[]} items read again at every opening */
export function menuButton(title, items, { hint } = {}) {
  const list = h('div', { popover: 'auto', class: 'menu', role: 'menu' });
  const opener = h('button', { type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', title: hint, class: 'opens' }, title);
  opener.popoverTargetElement = list;
  list.addEventListener('beforetoggle', (event) => {
    opener.ariaExpanded = String(event.newState === 'open');
    if (event.newState !== 'open') return;
    list.replaceChildren(...items().map((item) => h('button', {
      type: 'button', role: 'menuitem', disabled: item.disabled, onclick: () => { list.hidePopover(); item.run(); },
    }, h('span', { class: 'item' }, item.label ?? item.title, item.hint && h('small', {}, item.hint)))));
    const box = opener.getBoundingClientRect();
    list.style.top = `${box.bottom + 4}px`;
    list.style.left = `${Math.max(8, Math.min(box.left, innerWidth - 336))}px`;
  });
  list.addEventListener('keydown', (event) => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!by) return;
    event.preventDefault();
    const all = [...list.querySelectorAll('button:enabled')];
    all[(all.indexOf(document.activeElement) + by + all.length) % all.length]?.focus();
  });
  list.addEventListener('toggle', (event) => { if (event.newState === 'open') list.querySelector('button:enabled')?.focus(); });
  return h('span', { class: 'menu-button' }, opener, list);
}
