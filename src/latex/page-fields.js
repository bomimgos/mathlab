/** What every graph of the text can be asked: how wide it is on the page, where it is, and to go back to the tab it came from. */
import { h } from '../ui/dom.js';

/**
 * @param {{name: string, home: string, width: (name: string) => number, setWidth: (name: string, share: number) => void,
 *   actions: {back: () => void, refresh: () => void, open: () => void, find: () => void}}} given
 * @param {HTMLElement[]} [more] fields that only one kind of graph has
 */
export function createPageFields({ name, home, width, setWidth, actions }, more = []) {
  const share = h('input', { type: 'range', min: 0.1, max: 1, step: 0.05, 'aria-label': 'Width on the page', oninput: () => setWidth(name, Number(share.value)) });
  const text = h('span', { class: 'share' });
  const button = (title, run, hint) => h('button', { type: 'button', onclick: run, title: hint }, title);
  return {
    header: h('header', {}, button('‹ Back', actions.back), h('strong', {}, name)),
    section: h('section', { class: 'figure-page' },
      h('div', { class: 'field' }, h('label', {}, h('span', {}, 'Width'), h('span', { class: 'share-line' }, share, text))), ...more,
      h('p', { class: 'quiet' }, 'Changes appear on the page with the next Compile.'),
      h('div', { class: 'actions' }, button('Find in text', actions.find), button(`Open in ${home}`, actions.open, `Put this in the ${home} tab to work on it there`), button(`Update from ${home}`, actions.refresh, `Take what the ${home} tab shows now`))),
    update() {
      const now = width(name);
      share.disabled = Number.isNaN(now);
      if (!Number.isNaN(now)) share.value = now;
      share.style.setProperty('--at', `${((Number(share.value) - 0.1) / 0.9) * 100}%`);
      text.textContent = Number.isNaN(now) ? 'set in the text' : `${Math.round(now * 100)}% of the text`;
    },
  };
}
