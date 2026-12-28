/** The Appearance window. It opens over the right panel and blocks nothing, so that every choice can be seen in the scene at once. */
import { COLOR_SETS, ENVIRONMENTS, LIGHTS, SIGN_GRADIENTS, STRENGTH_GRADIENTS, SURFACE_PAINTS, THEMES } from '../core/looks.js';
import { h } from './dom.js';

const strip = (stops) => h('span', { class: 'preview', style: `background: linear-gradient(to right, ${stops.join(', ')})` });
const blocks = (colors) => strip(colors.flatMap((color, i) => [`${color} ${(100 * i) / colors.length}%`, `${color} ${(100 * (i + 1)) / colors.length}%`]));
const sky = ({ top, bottom, line }) => h('span', { class: 'preview sky', style: `--sky: ${top}; --floor: ${bottom}; --line: ${line}` });
const site = ({ id }) => h('span', { class: 'window', 'data-theme': id });
const ball = ({ amounts: [everywhere, lamp, , shine] }) => {
  const at = (light) => `color-mix(in srgb, #518bfe ${Math.min(100, 100 * light)}%, #000)`;
  const bright = `color-mix(in srgb, #fff ${100 * shine}%, ${at(everywhere + lamp)})`;
  return h('span', { class: 'preview' }, h('span', { class: 'ball', style: `background: radial-gradient(circle at 35% 30%, ${bright}, ${at(everywhere + lamp)} 22%, ${at(everywhere + lamp * 0.12)} 95%)` }));
};

export function createAppearanceWindow({ appearance, onColorDone }) {
  const updates = [];

  /** Cards that work as one group of radio buttons, so arrow keys move through them. */
  function cards(name, title, list, preview) {
    const inputs = list.map(({ id }) => h('input', { type: 'radio', name: `look-${name}`, value: id, onchange: () => appearance.choose(name, id) }));
    updates.push(() => { const { id } = appearance.get(name); for (const input of inputs) input.checked = input.value === id; });
    return h('fieldset', { class: name === 'theme' ? 'themes' : null }, h('legend', {}, title),
      h('div', { class: 'cards' }, list.map((entry, i) => h('label', { class: 'card' }, inputs[i], preview?.(entry), h('span', {}, entry.name)))));
  }

  const wells = COLOR_SETS[0].objects.map((_, i) => h('input', {
    type: 'color', 'aria-label': `Colour ${i + 1}`, oninput: (event) => appearance.setColor(i, event.target.value), onchange: onColorDone,
  }));
  updates.push(() => { const { objects } = appearance.get('colors'); wells.forEach((well, i) => { well.value = objects[i]; }); });

  const pages = [
    ['Colours', cards('colors', 'Colour set', COLOR_SETS, ({ objects }) => blocks(objects)),
      h('fieldset', {}, h('legend', {}, 'Your own colours'), h('div', { class: 'wells' }, wells)),
      h('p', {}, 'Objects with a colour from a set follow it. Colours picked by hand for one object stay.')],
    ['Gradients', cards('surfaces', 'Surfaces', SURFACE_PAINTS),
      cards('strength', 'Weak to strong', STRENGTH_GRADIENTS, ({ stops }) => strip(stops)),
      h('p', {}, 'For arrows, flow lines, degrees in a graph, and height.'),
      cards('sign', 'Negative to positive', SIGN_GRADIENTS, ({ stops }) => strip(stops)),
      h('p', {}, 'For curvature, flux and the hidden fourth coordinate.')],
    ['Environment', cards('environment', 'Background and grid', ENVIRONMENTS, sky), cards('light', 'Light on surfaces', LIGHTS, ball), cards('theme', 'Site theme', THEMES, site)],
  ].map(([title, ...content], i) => ({
    tab: h('button', { type: 'button', role: 'tab', id: `look-tab-${i}`, 'aria-controls': `look-page-${i}`, onclick: () => show(i) }, title),
    page: h('div', { role: 'tabpanel', id: `look-page-${i}`, 'aria-labelledby': `look-tab-${i}`, class: 'page' }, content),
  }));

  function show(active) {
    pages.forEach(({ tab, page }, i) => {
      tab.ariaSelected = String(i === active);
      tab.tabIndex = i === active ? 0 : -1;
      page.hidden = i !== active;
    });
  }
  const tabs = h('div', {
    class: 'tabs', role: 'tablist', 'aria-label': 'Appearance',
    onkeydown: (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      const next = (pages.findIndex(({ tab }) => tab === event.target) + step + pages.length) % pages.length;
      show(next);
      pages[next].tab.focus();
    },
  }, pages.map(({ tab }) => tab));

  let opener = null;
  const close = () => { element.hidden = true; opener?.focus(); };
  const bar = h('header', {}, h('h2', {}, 'Appearance'), h('button', { type: 'button', 'aria-label': 'Close', onclick: close }, 'Close'));
  const element = h('section', {
    class: 'looks', role: 'dialog', 'aria-label': 'Appearance', hidden: true,
    onkeydown: (event) => { if (event.key === 'Escape') { event.preventDefault(); close(); } },
  }, bar, tabs, pages.map(({ page }) => page), h('footer', {}, h('button', { type: 'button', onclick: () => { appearance.reset(); onColorDone(); } }, 'Reset to standard')));

  // Drag the window by its title. It always stays inside the app.
  let grip = null;
  bar.addEventListener('pointerdown', (event) => {
    if (event.target.closest('button')) return;
    grip = { x: event.clientX - element.offsetLeft, y: event.clientY - element.offsetTop };
    bar.setPointerCapture(event.pointerId);
  });
  bar.addEventListener('pointermove', (event) => {
    if (!grip) return;
    const { clientWidth, clientHeight } = element.offsetParent;
    const within = (x, room) => Math.max(0, Math.min(x, room));
    element.style.right = 'auto';
    element.style.left = `${within(event.clientX - grip.x, clientWidth - element.offsetWidth)}px`;
    element.style.top = `${within(event.clientY - grip.y, clientHeight - element.offsetHeight)}px`;
  });
  for (const type of ['pointerup', 'pointercancel']) bar.addEventListener(type, () => { grip = null; });

  const update = () => { for (const each of updates) each(); };
  appearance.on('change', update);
  update();
  show(0);

  return {
    element,
    get isOpen() { return !element.hidden; },
    toggle() {
      if (!element.hidden) return close();
      opener = document.activeElement;
      element.removeAttribute('style'); // back to its corner, which is always in sight
      element.hidden = false;
      tabs.querySelector('[aria-selected="true"]').focus();
    },
  };
}
