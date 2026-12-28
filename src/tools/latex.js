/** The LaTeX tab: a text editor, the compiled page, and the graphs that belong to the text. */
import { zip } from '../core/zip.js';
import { captionOf } from '../latex/caption.js';
import { Compiler } from '../latex/compiler.js';
import { createEditor } from '../latex/editor.js';
import { createFigurePanel } from '../latex/figure-panel.js';
import { createNodePanel } from '../latex/node-panel.js';
import { Figures } from '../latex/figures.js';
import { readLog } from '../latex/log.js';
import { createPdfView } from '../latex/pdf-view.js';
import { documentClass, figureBlock, included, insertBlock, PAGE_SETTINGS, pageSettings, setPage, setWidth, usePackage } from '../latex/source.js';
import { SpacePainter } from '../latex/space-painter.js';
import { outline } from '../latex/structure.js';
import { TEMPLATES } from '../latex/templates.js';
import { describe } from '../nodes/describe.js';
import { graphOf } from '../nodes/storage.js';
import { naturalWidth } from '../nodes/tikz.js';
import { h } from '../ui/dom.js';
import { choiceField } from '../ui/fields.js';
import { menuButton } from '../ui/menu.js';
import { nodePalette } from './nodes.js';
import { formatPoint } from './plane.js';

const MAX_TEXT = 2_000_000;
const small = matchMedia('(max-width: 820px)');
const KINDS = { plane: '2D graph', space: '3D scene', nodes: 'Node graph' };
const TABS = { plane: '2D', space: '3D', nodes: 'Nodes' };
const PAGE = 12.2; // width of the text in centimetres, about
const DRAWN = 0.7; // size of a node graph on the page, where 1 gives letters of 10 pt
const isMac = /Mac|iP(hone|ad)/.test(navigator.platform);

const HEADINGS = [['section', 'Section'], ['subsection', 'Subsection'], ['subsubsection', 'Subsubsection'], ['paragraph', 'Paragraph with a title'], [null, 'Plain text']];
const FORMULAS = [
  ['In the line', '$…$', (editor) => editor.wrap('$', '$')],
  ['On its own', 'One formula, centred', (editor) => editor.block('\\[\n  #{x}\n\\]')],
  ['Numbered', 'With a number to refer to', (editor) => editor.block('\\begin{equation}\n  #{x}\n\\end{equation}')],
  ['Several lines', 'Aligned at the equals signs', (editor) => editor.block('\\begin{align}\n  #{a} &= #{b} \\\\\n  &= #{c}\n\\end{align}')],
  ['Cases', 'One value for each condition', (editor) => editor.block('\\[\n  f(x) = \\begin{cases}\n    #{x} & \\text{if } #{x > 0} \\\\\n    #{0} & \\text{otherwise}\n  \\end{cases}\n\\]')],
  ['Matrix', 'Two by two', (editor) => editor.block('\\[\n  \\begin{pmatrix}\n    #{a} & #{b} \\\\\n    #{c} & #{d}\n  \\end{pmatrix}\n\\]')],
];
const BLOCKS = [
  ['Table', 'Rows and columns with a caption', (editor) => editor.block('\\begin{table}[ht]\n  \\centering\n  \\begin{tabular}{lcr}\n    \\hline\n    #{Left} & #{Middle} & #{Right} \\\\\n    \\hline\n    #{a} & #{b} & #{c} \\\\\n    \\hline\n  \\end{tabular}\n  \\caption{#{Caption}}\n\\end{table}')],
  ['Quotation', 'Moved in from both sides', (editor) => editor.block('\\begin{quote}\n  #{Text}\n\\end{quote}')],
  ['Code', 'Letters exactly as typed', (editor) => editor.block('\\begin{verbatim}\n#{code}\n\\end{verbatim}')],
  ['Footnote', 'At the bottom of the page', (editor) => editor.wrap('\\footnote{', '}')],
  ['Contents', 'A list of all headings', (editor) => editor.block('\\tableofcontents\n')],
];

export function createLatexTool({ parts, commands, report, shell, changed, stats, capture, openIn, download, appearance, desk = null }) {
  const compiler = new Compiler();
  const painterOf = () => painter;
  const figures = new Figures({ registry: parts.registry, painter: painterOf, environment: () => appearance.get('environment') });
  const painter = new SpacePainter(figures);
  let pdf = null, log = '', running = null, panel = null, share = 0.5, stale = false, ready = false, job = 0;

  // ---- The pane: tools above, text at the left, page at the right ------------------------------------------------------
  const textBox = h('div', { class: 'tex-text' });
  const problems = h('div', { class: 'tex-problems', hidden: true });
  const compileButton = h('button', { type: 'button', class: 'primary compile', title: `Make the page (${isMac ? '⌘' : 'Ctrl '}Enter)`, onclick: () => (running ? compiler.stop() : compile()) }, 'Compile');
  const icon = (label, title, run, extra = '') => h('button', { type: 'button', title, 'aria-label': title, class: extra, onclick: run }, label);
  const choice = ([title, hint, run]) => ({ title, hint, run: () => run(editor) });
  const bar = h('div', { class: 'tex-bar', role: 'toolbar', 'aria-label': 'Styles' },
    menuButton('Heading', () => HEADINGS.map(([kind, title]) => ({ title, run: () => editor.heading(kind) })), { hint: 'Make this line a heading' }),
    icon('B', 'Bold', () => editor.wrap('\\textbf{', '}'), 'bold'), icon('I', 'Italic', () => editor.wrap('\\textit{', '}'), 'italic'), icon('U', 'Underlined', () => editor.wrap('\\underline{', '}'), 'underlined'),
    icon('•', 'List with points', () => editor.list('itemize')), icon('1.', 'Numbered list', () => editor.list('enumerate')),
    menuButton('Formula', () => FORMULAS.map(choice)), menuButton('Insert', () => BLOCKS.map(choice)),
    menuButton('Graph', () => [
      ...Object.entries(KINDS).map(([kind, title]) => ({ title, hint: `What the ${TABS[kind]} tab shows now`, run: () => insertGraph(kind) })),
      ...figures.all().map(({ name }) => ({ title: `Edit ${name}`, run: () => choose(name) })),
    ], { hint: 'Insert a graph where the cursor is' }),
    menuButton('Fold', () => [
      { title: 'Minimise all sections', run: () => editor.fold(({ kind, name }) => kind === 'heading' || name === 'frame') },
      { title: 'Minimise all blocks', hint: 'Formulas, figures, lists, comments and the preamble', run: () => editor.fold(({ kind }) => kind !== 'heading') },
      { title: 'Minimise only the preamble', run: () => editor.fold(({ kind }) => kind === 'preamble') },
      { title: 'Minimise or show the block here', run: () => editor.foldHere() },
      { title: 'Show everything', run: () => editor.unfoldAll() },
    ], { hint: 'Hide parts of the text' }),
    h('span', { class: 'gap' }), compileButton);
  const viewer = createPdfView({ onDownload: () => savePdf() });
  const divider = h('div', { class: 'tex-divider', role: 'separator', tabindex: '0', 'aria-orientation': 'vertical', 'aria-label': 'Resize text and page' });
  const pane = h('section', { class: 'latex', 'aria-label': 'LaTeX' }, h('div', { class: 'tex-edit' }, bar, textBox, problems), divider);
  const setShare = (next) => { share = Math.max(0.25, Math.min(0.75, next)); pane.style.setProperty('--share', `${share * 100}%`); changed(); };
  divider.addEventListener('pointerdown', (event) => { divider.setPointerCapture(event.pointerId); event.preventDefault(); });
  divider.addEventListener('pointermove', (event) => {
    if (!divider.hasPointerCapture(event.pointerId)) return;
    const box = pane.getBoundingClientRect();
    setShare((event.clientX - box.left) / box.width);
  });
  divider.addEventListener('keydown', (event) => { const by = { ArrowLeft: -0.05, ArrowRight: 0.05 }[event.key]; if (by) setShare(share + by); });

  const editor = createEditor({
    parent: textBox,
    onChange: (typed) => { if (!ready) return; if (typed) { stale = true; markStale(); } listSoon(); changed(); },
    onMove: () => { if (ready) { count(); markOutline(); } },
  });

  function count() {
    const { text, line } = editor;
    const words = text.replace(/\\begin\{document\}|\\[a-zA-Z]+\*?|[{}$\\]/g, ' ').match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
    stats('latex', `Line ${line} of ${editor.view.state.doc.lines} · ${words.toLocaleString('en')} words`);
  }

  // ---- The page --------------------------------------------------------------------------------------------------------
  /** The page stands beside the text when there is room, and otherwise lies over the other half until it is sent back. */
  const beside = () => !shell.split && !small.matches;
  function place() {
    pane.classList.toggle('alone', !beside());
    if (beside()) { if (viewer.element.parentNode !== pane) pane.append(viewer.element); } else if (viewer.element.parentNode === pane) viewer.element.remove();
  }
  const showPage = () => { if (!beside() && !viewer.element.isConnected) shell.cover({ element: viewer.element, title: 'PDF', beside: 'latex' }); };
  const markStale = () => { viewer.element.classList.toggle('stale', stale && Boolean(pdf)); };

  compiler.on('progress', ({ stage, done }) => {
    if (!running) return;
    const words = { download: `Loading LaTeX, the first time only… ${done === null ? '' : `${Math.round(done * 100)}%`}`, start: 'Starting LaTeX…', typeset: done > 1 ? `Compiling, pass ${done}…` : 'Compiling…' }[stage];
    if (words) viewer.say(h('span', {}, words), stage === 'download' && done !== null ? h('progress', { max: 1, value: done }) : null);
  });

  /** The text and the graphs it uses, as files. */
  async function project() {
    const text = editor.text;
    const names = [...new Set(included(text).map(({ name }) => name))].filter((name) => figures.get(name));
    const files = [['main.tex', text]];
    for (const name of names) files.push(await figures.file(name));
    return files;
  }

  async function compile() {
    if (running) return;
    running = true;
    compileButton.textContent = 'Stop';
    showPage();
    viewer.say(h('span', {}, 'Compiling…'));
    const mine = ++job;
    try {
      const files = await project();
      const text = files[0][1];
      const kept = await desk?.begin(); // the text is on the disk before its page is
      const result = await compiler.compile([...(await desk?.extras() ?? []), ...files]);
      if (mine !== job) return; // another text was opened meanwhile
      log = result.log;
      const found = readLog(log);
      list(found, !result.pdf);
      if (result.pdf) {
        pdf = result.pdf;
        await viewer.show(pdf);
        stale = editor.text !== text;
        viewer.say(null);
        await kept?.({ pdf, files: files.slice(1) });
      } else viewer.say(h('span', {}, 'LaTeX made no page. The problems are listed below the text.'));
    } catch (error) {
      if (mine === job) viewer.say(h('span', {}, error.message));
    } finally {
      running = null;
      compileButton.textContent = 'Compile';
      markStale();
    }
  }

  function list(found, failed) {
    editor.mark(found);
    const errors = found.filter(({ severity }) => severity === 'error').length;
    problems.hidden = !found.length && !failed;
    const first = errors > 2 ? h('p', { class: 'quiet' }, 'Start with the first one. Later ones often go away with it.') : null;
    const showLog = h('details', {}, h('summary', {}, 'Everything LaTeX said'), h('pre', {}, log));
    problems.replaceChildren(...[
      h('header', {}, h('span', {}, errors ? `${errors} ${errors === 1 ? 'problem' : 'problems'}` : found.length ? 'The page is fine, but look at this' : 'LaTeX stopped'), h('button', { type: 'button', 'aria-label': 'Close', title: 'Close', onclick: () => { problems.hidden = true; } }, '×')),
      first, h('ul', {}, found.slice(0, 50).map(({ line, message, hint, severity }) => h('li', { class: severity }, h('button', { type: 'button', disabled: !line, onclick: () => editor.goTo(line) },
        h('span', { class: 'where' }, line ? `Line ${line}` : ''), h('span', {}, message, hint ? h('small', {}, hint) : null))))), showLog].filter(Boolean));
  }

  // ---- Left panel -----------------------------------------------------------------------------------------------------
  const contents = h('ul', { class: 'tex-outline' });
  const graphs = h('ul', { class: 'tex-graphs' });
  const pageFields = Object.entries(PAGE_SETTINGS).map(([name, { label, options }]) => ({ name, ...choiceField({ label, options: () => options, onChange: (value) => editor.apply(setPage(editor.text, name, value ?? '')) }) }));
  const page = h('section', {}, h('h3', {}, 'Page'), pageFields.map(({ element }) => element));
  const home = h('div', { class: 'tex-panel' }, desk ? documentCard() : null, h('section', {}, h('h3', {}, 'Contents'), contents), h('section', {}, h('h3', {}, 'Graphs'), graphs), page);
  const left = h('div', { class: 'tex-left' }, home);

  /** Which document of the library this is, and whether it is saved. */
  function documentCard() {
    const name = h('div', { class: 'name' }), state = h('p', { class: 'quiet' });
    const show = () => {
      name.textContent = desk.name ?? 'Not in the library yet';
      state.textContent = { saved: `Saved${desk.folder ? ` in ${desk.folder}` : ''}`, waiting: 'Saving…', draft: 'It is added with your first change.', failed: desk.problem }[desk.state];
      state.classList.toggle('problem', desk.state === 'failed');
    };
    desk.on('change', show);
    show();
    return h('section', { class: 'tex-document' }, h('h3', {}, 'Document'), name, state,
      h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => commands.run('tab.library') }, 'Library'), h('button', { type: 'button', onclick: () => commands.run('library.new') }, 'New…')));
  }

  let timer;
  const listSoon = () => { clearTimeout(timer); timer = setTimeout(refresh, 120); };
  let entries = [];
  function refresh() {
    clearTimeout(timer);
    const { text } = editor, { blocks } = editor;
    entries = outline(text);
    contents.replaceChildren(...(entries.length ? entries.map(({ line, depth, title }) => {
      const block = blocks.find((each) => each.line === line && (each.kind === 'heading' || each.name === 'frame'));
      return h('li', { style: `--depth: ${depth}` },
        h('button', { type: 'button', class: 'fold', disabled: !block, title: block?.folded ? 'Show again' : 'Minimise', 'aria-label': `${block?.folded ? 'Show' : 'Minimise'} ${title}`, 'aria-expanded': block && String(!block.folded), onclick: () => editor.fold((each) => each.line === line && each.kind === block.kind, !block.folded) }, block?.folded ? '▸' : '▾'),
        h('button', { type: 'button', class: 'title', onclick: () => editor.goTo(line + 1) }, title));
    }) : [h('li', { class: 'quiet' }, 'Headings appear here.')]));
    markOutline();
    const used = new Set(included(text).map(({ name }) => name));
    graphs.replaceChildren(...(figures.all().length ? figures.all().map(({ name, kind }) => h('li', {},
      h('button', { type: 'button', class: 'title', onclick: () => choose(name) }, name, h('small', {}, used.has(name) ? KINDS[kind] : `${KINDS[kind]}, not in the text`)),
      used.has(name) ? null : h('button', { type: 'button', onclick: () => putInText(name) }, 'Insert'),
      used.has(name) ? null : h('button', { type: 'button', title: 'Delete', 'aria-label': `Delete ${name}`, onclick: () => figures.remove(name) }, '×')))
      : [h('li', { class: 'quiet' }, 'Graph in the bar above the text inserts what the 2D, 3D or Nodes tab shows.')]));
    const settings = pageSettings(text);
    page.hidden = !settings || documentClass(text) === 'beamer';
    if (settings) for (const { name, update } of pageFields) update(settings[name]);
    if (panel) { followCaption(); panel.update(); }
    shell.refresh();
    count();
  }
  function markOutline() {
    const line = editor.line - 1, now = entries.findLastIndex((entry) => entry.line <= line);
    [...contents.children].forEach((item, i) => item.classList.toggle('now', i === now && entries.length > 0));
  }

  // ---- Graphs ---------------------------------------------------------------------------------------------------------
  const widthOf = (name) => included(editor.text).find((each) => each.name === name)?.width ?? NaN;
  function choose(name) {
    panel?.close();
    panel = null;
    if (!name || !figures.get(name)) { left.replaceChildren(home); refresh(); shell.refresh(); return; }
    const { kind } = figures.get(name);
    try {
      panel = (kind === 'nodes' ? createNodePanel : createFigurePanel)({ figures, palette: () => nodePalette(appearance), painter, parts, report, formatPoint, width: widthOf, setWidth: (each, value) => editor.apply(setWidth(editor.text, each, value)) }, name, {
        back: () => choose(null),
        find: () => { const at = included(editor.text).find((each) => each.name === name)?.from; if (at === undefined) report(`${name} is not in the text.`); else editor.goTo(editor.view.state.doc.lineAt(at).number); },
        open: () => openIn(kind, figures.get(name)),
        refresh: () => { const taken = capture(kind); if (!taken) { report('There is nothing to take yet.'); return; } figures.set(name, taken); choose(name); refresh(); },
      });
    } catch (error) { report(error.message); left.replaceChildren(home); return; }
    left.replaceChildren(panel.element);
    left.scrollTop = 0;
    shell.refresh();
  }
  figures.on('change', (name) => {
    if (!ready) return;
    listSoon();
    stale = true;
    markStale();
    shell.refresh();
    changed();
  });

  /** Write a block at the cursor, with the package it needs, as one step of undo. The cursor goes below it. */
  function write(block, packages) {
    const { text, at } = editor;
    const extra = packages.map((name) => usePackage(text, name)).filter(Boolean);
    const isSlides = documentClass(text) === 'beamer' && !editor.blocks.some(({ name, line, end }) => name === 'frame' && line < editor.line && end >= editor.line);
    const edit = insertBlock(text, at, isSlides ? `\\begin{frame}\n${block.trim().replace(/^/gm, '  ')}\n\\end{frame}` : block);
    const before = extra.filter(({ from }) => from <= edit.from);
    // Two packages at one place are one edit.
    const joined = before.length > 1 ? [{ ...before[0], insert: before.map(({ insert }) => insert).join('') }] : before;
    editor.apply([...joined, { from: edit.from, to: edit.to, insert: edit.insert }], { cursor: edit.cursor + joined.reduce((sum, { insert }) => sum + insert.length, 0), show: true });
  }
  function putInText(name) {
    const { kind, caption, graph } = figures.get(name);
    if (kind !== 'nodes') { write(figureBlock(name, caption), ['graphicx']); return; }
    // Letters should come out a little smaller than those of the text, whatever the size of the graph.
    const share = Math.max(0.1, Math.min(1, Math.round(((naturalWidth(graphOf(graph)) * DRAWN) / PAGE) * 20) / 20));
    write(figureBlock(name, caption, { drawn: true, share }), ['graphicx', 'tikz']);
  }
  /** A caption that was written by the app follows its graph. One that a person changed stays as it is. */
  function followCaption() {
    const { name, caption: old } = figures.get(panel.name) ?? {};
    if (!name) return;
    const caption = panel.caption();
    if (caption === old) return;
    const { text } = editor, near = included(text).find((each) => each.name === name);
    const at = near ? text.indexOf(`\\caption{${old}}`, near.to) : -1;
    figures.set(name, { caption });
    if (at >= 0 && at - near.to < 200) editor.apply({ from: at, to: at + old.length + 10, insert: `\\caption{${caption}}` });
  }

  function insertGraph(kind) {
    const taken = capture(kind);
    if (!taken) { report(`The ${TABS[kind]} tab is empty, so there is nothing to insert.`); return; }
    const caption = kind === 'nodes' ? describe(graphOf(taken.graph)).caption : captionOf(figures.session(taken), kind);
    const name = figures.add({ kind, ...taken, caption });
    putInText(name);
    report(`Inserted as ${name}${shell.active.id === 'latex' ? '' : ', below the last one'}.`);
    if (shell.active.id === 'latex') choose(name);
  }

  // ---- Files and commands ----------------------------------------------------------------------------------------------
  const named = (other) => desk?.name ?? other;
  function savePdf() { if (pdf) download(pdf, `${named('page')}.pdf`, 'application/pdf'); }
  const add = (group, items) => items.forEach((command) => commands.add({ group, tool: 'latex', ...command }));
  add('Text', [
    { id: 'latex.compile', title: 'Compile', keys: ['Mod+Enter'], run: compile },
    { id: 'latex.page', title: 'Show the page', enabled: () => !beside(), run: showPage },
    { id: 'latex.find', title: 'Find and replace', keys: ['Mod+F'], run: () => editor.find() },
    { id: 'latex.comment', title: 'Turn lines into comments, or back', keys: ['Mod+/'], run: () => editor.comment() },
    { id: 'latex.bold', title: 'Bold', keys: ['Mod+B'], run: () => editor.wrap('\\textbf{', '}') },
    { id: 'latex.italic', title: 'Italic', keys: ['Mod+I'], run: () => editor.wrap('\\textit{', '}') },
  ]);
  add('File', [
    ...(desk ? [{ id: 'latex.save', title: 'Save in the library', about: 'This also happens by itself while you write', keys: ['Mod+S'], run: async () => { if (await desk.flush(true)) report(`Saved as ${desk.name}.`); } }] : []),
    { id: 'latex.tex', title: 'Save the text as .tex', run: () => download(editor.text, `${named('main')}.tex`, 'text/x-tex') },
    { id: 'latex.zip', title: 'Save text and graphs together', about: 'A .zip file that other LaTeX editors can open', run: async () => download(zip([...(await desk?.extras() ?? []), ...await project()]), `${named('latex')}.zip`, 'application/zip') },
    { id: 'latex.pdf', title: 'Save the PDF', enabled: () => Boolean(pdf), run: savePdf },
    { id: 'latex.open', title: desk ? 'Import a .tex file…' : 'Open a .tex file…', run: () => (desk ? commands.run('library.import') : pick()) },
  ]);
  add('Add', [
    ...Object.entries(KINDS).map(([kind, title]) => ({ id: `latex.graph.${kind}`, title, run: () => insertGraph(kind) })),
    ...[...FORMULAS.map(([title, ...rest]) => [`Formula: ${title.toLowerCase()}`, ...rest]), ...BLOCKS].map(([title, about, run]) => ({ id: `latex.add.${title}`, title, about, run: () => run(editor) })),
  ]);
  const replaceText = (text) => { editor.apply({ from: 0, to: editor.text.length, insert: text }, { cursor: 0 }); choose(null); };
  add('Examples', TEMPLATES.map(({ title, about, text }) => ({ id: `latex.template.${title}`, title, about: desk ? `${about} Starts a new document.` : about, run: () => { if (desk) return desk.start(title, text); replaceText(text); report('Undo brings back the text from before.'); } })));
  function pick() {
    const input = h('input', { type: 'file', accept: '.tex,text/x-tex,text/plain' });
    input.addEventListener('change', async () => { if (input.files[0]) replaceText((await input.files[0].text()).slice(0, MAX_TEXT).replaceAll('\r\n', '\n')); });
    input.click();
  }

  // The panel of a graph has a history of its own while it is open and in use.
  const own = () => (panel && left.contains(document.activeElement) ? panel.document : null);

  editor.open(TEMPLATES[0].text);
  viewer.say(h('span', {}, `Press Compile or ${isMac ? '⌘' : 'Ctrl '}Enter to make the page.`));
  ready = true;
  refresh();

  return {
    id: 'latex', title: 'LaTeX', pane, left, leftTitle: 'Contents', insertGraph,
    onShown: () => { compiler.warm(); editor.view.requestMeasure(); listSoon(); },
    onArranged: () => { place(); editor.view.requestMeasure(); count(); },
    /** Another tool hands over a formula. */
    insertTex(text, packages = ['amsmath']) { write(text, packages); report('Inserted in the LaTeX text.'); },
    setLook(_, { rebuild }) { if (rebuild || painter.element.isConnected) painter.restyle(); else painter.style++; panel?.setLook(); },
    clear: () => replaceText(TEMPLATES.at(-1).text),
    undo: () => (own()?.undoLabel ? own().undo() : editor.undo()),
    redo: () => (own()?.redoLabel ? own().redo() : editor.redo()),
    canUndo: () => Boolean(own()?.undoLabel) || editor.canUndo(),
    canRedo: () => Boolean(own()?.redoLabel) || editor.canRedo(),
    save: () => ({ text: editor.text, at: editor.at, folds: editor.folds(), share, figures: figures.save() }),
    /** Names of the files beside the text, which graphs must not take. */
    avoid(names) { figures.taken = new Set(names.map((name) => name.replace(/\.[^.]*$/, ''))); },
    /** Show the page that was compiled last time. */
    async showPdf(data, old) { const mine = job; await viewer.show(data); if (mine !== job) return; pdf = data; stale = old; viewer.say(null); markStale(); shell.refresh(); },
    open(saved) {
      job++;
      if (running) compiler.stop();
      ready = false;
      panel?.close();
      panel = null;
      left.replaceChildren(home);
      const lost = figures.open(saved?.figures);
      editor.open(typeof saved?.text === 'string' ? saved.text.slice(0, MAX_TEXT) : TEMPLATES[0].text, { folds: Array.isArray(saved?.folds) ? saved.folds : [], at: Number.isInteger(saved?.at) && saved.at > 0 ? saved.at : 0 });
      setShare(Number.isFinite(saved?.share) ? saved.share : 0.5);
      pdf = null; log = ''; stale = false;
      viewer.clear();
      problems.hidden = true;
      viewer.say(h('span', {}, `Press Compile or ${isMac ? '⌘' : 'Ctrl '}Enter to make the page.`));
      ready = true;
      refresh();
      if (lost.length) report(`Some graphs of the text could not be read: ${lost.join(', ')}`);
    },
  };
}
