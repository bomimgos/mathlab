/** Shows a compiled document: pages one below the other, drawn when they come into view. */
import { h } from '../ui/dom.js';

const VENDOR = new URL('../../vendor/pdfjs/', import.meta.url).href;
const ZOOMS = [0.5, 0.67, 0.8, 1, 1.25, 1.5, 2, 3];
let library = null;

async function load() {
  library ??= import(`${VENDOR}pdf.js`).then((pdf) => { pdf.GlobalWorkerOptions.workerSrc = `${VENDOR}pdf.worker.js`; return pdf; });
  return library;
}

export function createPdfView({ onDownload = null } = {}) {
  const pages = h('div', { class: 'pdf-pages' });
  const note = h('div', { class: 'pdf-note' });
  const count = h('span', { class: 'pdf-count' });
  const level = h('button', { type: 'button', title: 'Fit the width', onclick: () => setZoom(1) }, 'Fit');
  const save = h('button', { type: 'button', disabled: true, hidden: !onDownload, onclick: onDownload }, 'Save PDF');
  const element = h('section', { class: 'pdf', 'aria-label': 'PDF' },
    h('div', { class: 'pdf-bar' }, count, h('button', { type: 'button', title: 'Smaller', 'aria-label': 'Smaller', onclick: () => step(-1) }, '−'), level, h('button', { type: 'button', title: 'Larger', 'aria-label': 'Larger', onclick: () => step(1) }, '+'), save),
    note, pages);
  let open = null, task = null, zoom = 1, turn = 0, seen = null;

  const sheets = () => [...pages.children];
  const step = (by) => setZoom(ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.findIndex((each) => each >= zoom - 1e-6) + by))]);
  function setZoom(next) {
    zoom = next;
    level.textContent = zoom === 1 ? 'Fit' : `${Math.round(zoom * 100)}%`;
    relayout();
  }
  const width = () => Math.min(900, Math.max(200, pages.clientWidth - 48)) * zoom; // 48: the space at both sides, see .pdf-pages

  /** Give every page its size, and draw again what is in view. */
  function relayout() {
    const place = pages.scrollHeight ? pages.scrollTop / pages.scrollHeight : 0;
    for (const sheet of sheets()) {
      sheet.style.width = `${width()}px`;
      sheet.dataset.drawn = '';
    }
    pages.scrollTop = place * pages.scrollHeight;
    seen?.disconnect();
    seen = new IntersectionObserver((entries) => { for (const { isIntersecting, target } of entries) if (isIntersecting) draw(target); }, { root: pages, rootMargin: '400px' });
    for (const sheet of sheets()) seen.observe(sheet);
  }

  async function draw(sheet) {
    const mine = open, size = Math.round(sheet.clientWidth * Math.min(devicePixelRatio, 3));
    if (!mine || !size || sheet.dataset.drawn === String(size)) return;
    sheet.dataset.drawn = String(size);
    const page = await mine.getPage(Number(sheet.dataset.page));
    if (open !== mine) return;
    const viewport = page.getViewport({ scale: size / page.getViewport({ scale: 1 }).width });
    const canvas = h('canvas', { width: Math.round(viewport.width), height: Math.round(viewport.height) });
    // Another document can take the place of this one while a page is being drawn, which ends the drawing.
    try { await page.render({ canvas, viewport }).promise; } catch (error) { if (open === mine) throw error; return; }
    if (open === mine && sheet.dataset.drawn === String(size)) sheet.replaceChildren(canvas);
  }

  let shownWidth = 0;
  new ResizeObserver(() => {
    if (!pages.clientWidth || pages.clientWidth === shownWidth) return;
    shownWidth = pages.clientWidth;
    relayout();
  }).observe(pages);

  return {
    element,
    /** @param {string | Node | null} message replaces the pages until it is taken away with null */
    say(...message) { note.replaceChildren(...message.filter(Boolean)); },
    /** Show a new document at the place where the last one was being read. */
    async show(data) {
      const mine = ++turn;
      const pdf = await load();
      const loading = pdf.getDocument({ data: data.slice(), standardFontDataUrl: `${VENDOR}standard_fonts/`, isEvalSupported: false });
      const next = await loading.promise;
      const made = [];
      for (let number = 1; number <= next.numPages; number++) {
        const { width: w, height: t } = (await next.getPage(number)).getViewport({ scale: 1 });
        const sheet = h('div', { class: 'pdf-page', 'data-page': number, role: 'img', 'aria-label': `Page ${number}` });
        sheet.style.aspectRatio = `${w} / ${t}`;
        made.push(sheet);
      }
      if (mine !== turn) { loading.destroy(); return; }
      const before = task, { scrollTop } = pages;
      // The old pages stay behind the new ones until those are drawn, so nothing flashes.
      made.forEach((sheet, i) => { const old = pages.children[i]?.firstChild; if (old) sheet.append(old); });
      open = next;
      task = loading;
      pages.replaceChildren(...made);
      count.textContent = `${next.numPages} ${next.numPages === 1 ? 'page' : 'pages'}`;
      save.disabled = false;
      relayout();
      pages.scrollTop = scrollTop;
      before?.destroy();
    },
    clear() {
      turn++;
      task?.destroy();
      open = task = null;
      pages.replaceChildren();
      count.textContent = '';
      save.disabled = true;
    },
  };
}
