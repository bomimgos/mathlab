/** The Library tab: every .tex file and PDF in the folder of the app, to look through, to open and to export. */
import { createPdfView } from '../latex/pdf-view.js';
import { arrange, changedAt, dateText, isIn, pageState } from '../library/items.js';
import { askText } from '../ui/ask.js';
import { h } from '../ui/dom.js';
import { menuButton } from '../ui/menu.js';

const STATES = { ready: 'PDF', old: 'PDF is older than the text', none: 'Not compiled yet', only: 'PDF without text' };
const SORTS = { recent: 'Last changed', name: 'Name' };
const MAX_SHOWN = 200_000; // characters of a text in the preview
const plural = (count, word) => `${count.toLocaleString('en')} ${word}${count === 1 ? '' : 's'}`;

export function createLibraryTool({ files, desk, templates, commands, report, shell, stats, changed }) {
  let all = { root: '', folders: [], items: [] }, shown = [];
  let place = null, words = '', sort = 'recent', look = 'pdf';
  let picked = new Set(), last = null; // paths, and the one that was picked last
  let previewed = '', turn = 0;

  const attempt = (task) => async (...data) => { try { return await task(...data); } catch (error) { report(error.message); return undefined; } };
  const chosen = () => all.items.filter(({ path }) => picked.has(path));
  const only = () => (picked.size === 1 ? chosen()[0] ?? null : null);

  // ---- The list -------------------------------------------------------------------------------------------------------
  const search = h('input', { type: 'search', placeholder: 'Search by name', 'aria-label': 'Search the library', oninput: () => { words = search.value; list(); } });
  const order = h('select', { 'aria-label': 'Order', onchange: () => { sort = order.value; list(); changed(); } }, Object.entries(SORTS).map(([value, title]) => h('option', { value }, title)));
  const rows = h('ul', { class: 'library-rows', role: 'listbox', tabindex: '0', 'aria-multiselectable': 'true', 'aria-label': 'Documents' });
  const nothing = h('div', { class: 'library-empty' });
  const listing = h('div', { class: 'library-list' },
    h('div', { class: 'library-bar' }, search, order,
      menuButton('New', () => templates.map(({ title, about, text }) => ({ title, hint: about, run: () => create(text) })), { hint: 'Start a document' }),
      h('button', { type: 'button', onclick: () => commands.run('library.import') }, 'Import…')),
    rows, nothing);

  function list() {
    shown = arrange(all.items, { place, words, sort });
    const visible = new Set(shown.map(({ path }) => path));
    picked = new Set([...picked].filter((path) => visible.has(path)));
    rows.replaceChildren(...shown.map((item) => {
      const state = pageState(item);
      const row = h('li', { role: 'option', id: `document-${all.items.indexOf(item)}`, 'data-path': item.path, 'aria-selected': String(picked.has(item.path)) },
        h('span', { class: 'title' }, item.name, item.path === desk.path ? h('small', { class: 'here' }, 'Open') : null),
        h('time', { datetime: new Date(changedAt(item)).toISOString(), title: new Date(changedAt(item)).toLocaleString() }, dateText(changedAt(item))),
        h('small', { class: state }, [place === null || item.folder !== place ? item.folder.replaceAll('/', ' › ') : '', STATES[state]].filter(Boolean).join(' · ')));
      row.addEventListener('click', (event) => pick(item.path, { add: event.metaKey || event.ctrlKey, range: event.shiftKey }));
      row.addEventListener('dblclick', () => edit(item));
      return row;
    }));
    rows.hidden = !shown.length;
    nothing.hidden = shown.length > 0;
    nothing.textContent = words ? 'Nothing has this name.' : all.items.length ? 'This folder is empty.' : 'Your documents appear here. Start one with New, or bring in files with Import.';
    count();
    preview();
  }
  function count() { stats('library', picked.size > 1 ? `${picked.size} of ${plural(shown.length, 'document')} chosen` : plural(shown.length, 'document')); }

  function pick(path, { add = false, range = false } = {}) {
    if (range && last && shown.some((item) => item.path === last)) {
      const [from, to] = [last, path].map((each) => shown.findIndex((item) => item.path === each)).toSorted((a, b) => a - b);
      picked = new Set(shown.slice(from, to + 1).map((item) => item.path));
    } else {
      if (!add) picked = new Set([path]); else if (!picked.delete(path)) picked.add(path);
      last = path;
    }
    for (const row of rows.children) {
      row.ariaSelected = String(picked.has(row.dataset.path));
      if (row.dataset.path === path) { rows.setAttribute('aria-activedescendant', row.id); row.scrollIntoView({ block: 'nearest' }); }
    }
    count();
    preview();
  }
  rows.addEventListener('keydown', (event) => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (by && shown.length) {
      event.preventDefault();
      const at = shown.findIndex(({ path }) => path === last);
      pick(shown[Math.max(0, Math.min(shown.length - 1, at < 0 ? 0 : at + by))].path);
    } else if (event.key === 'Enter' && only()) { event.preventDefault(); edit(only()); } else if (event.key === 'Backspace' && event.metaKey && picked.size) { event.preventDefault(); discard(); } else if (event.key.toLowerCase() === 'a' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      picked = new Set(shown.map(({ path }) => path));
      list();
    }
  });

  // ---- The preview ----------------------------------------------------------------------------------------------------
  const viewer = createPdfView();
  const source = h('pre', { class: 'library-source', tabindex: '0' });
  const title = h('h2', {}), about = h('p', { class: 'quiet' });
  const looks = h('div', { class: 'modes', role: 'group', 'aria-label': 'Show' },
    [['pdf', 'PDF'], ['tex', 'Text']].map(([id, name]) => h('button', { type: 'button', 'data-look': id, onclick: () => { look = id; preview(); } }, name)));
  const openButton = h('button', { type: 'button', class: 'primary', onclick: () => edit(only()) }, 'Open in LaTeX');
  const actions = h('div', { class: 'library-actions' }, openButton,
    menuButton('Export', () => {
      const items = chosen(), one = items.length === 1;
      return [
        { title: one ? 'PDF' : 'PDFs', hint: one ? 'The compiled page' : 'One file for each document', disabled: !items.some(({ pdf }) => pdf !== null), run: () => send('pdf') },
        { title: one ? '.tex file' : '.tex files', hint: 'Only the text', disabled: !items.some(({ text }) => text !== null), run: () => send('tex') },
        { title: 'Everything as .zip', hint: 'Text, PDF and graphs', run: () => send('all') },
      ];
    }),
    menuButton('More', () => {
      const one = only();
      return [
        ...(one ? [{ title: 'Rename…', run: () => rename(one) }, { title: 'Duplicate', run: () => copy(one) }] : []),
        { title: 'Move to a folder…', run: relocate },
        ...(one ? [{ title: 'Show in Finder', run: attempt(() => files.reveal(one.path)) }] : []),
        { title: 'Move to Trash', run: discard },
      ];
    }), looks);
  const head = h('header', { class: 'library-head' }, h('div', {}, title, about), actions);
  const detail = h('div', { class: 'library-detail' }, head, viewer.element, source);
  const pane = h('section', { class: 'library', 'aria-label': 'Library' }, listing, detail);

  const preview = attempt(async () => {
    const items = chosen(), item = only();
    actions.hidden = !items.length;
    looks.hidden = openButton.hidden = !item || item.text === null;
    title.textContent = item ? item.name : items.length ? plural(items.length, 'document') : 'Choose a document';
    about.textContent = item ? `${STATES[pageState(item)]} · changed ${new Date(changedAt(item)).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : items.length ? 'Export, move or delete them together.' : 'Its page appears here.';
    const show = !item ? null : item.pdf === null ? 'tex' : item.text === null ? 'pdf' : look;
    for (const button of looks.children) { button.ariaPressed = String(button.dataset.look === show); button.disabled = button.dataset.look === 'pdf' && item?.pdf === null; }
    viewer.element.hidden = show !== 'pdf';
    source.hidden = show !== 'tex';
    if (pane.hidden) return; // drawn when the tab is opened
    const key = item ? JSON.stringify([item.path, show, show === 'pdf' ? item.pdf : item.text]) : '';
    if (key === previewed) return;
    previewed = key;
    const mine = ++turn;
    if (show === 'pdf') {
      const data = await files.readPdf(item.path);
      if (mine !== turn) return;
      viewer.clear();
      viewer.say(data ? null : 'This PDF is not there any more.');
      if (data) await viewer.show(data).catch(() => { if (mine === turn) viewer.say('This PDF cannot be read. It may be damaged or locked with a password.'); });
    } else if (show === 'tex') {
      source.textContent = '';
      const content = await files.read(item.path);
      if (mine === turn) { source.textContent = content?.text.slice(0, MAX_SHOWN) ?? ''; source.scrollTop = 0; }
    }
  });

  // ---- Folders --------------------------------------------------------------------------------------------------------
  const places = h('ul', { class: 'library-places' });
  const where = h('p', { class: 'quiet path' });
  const left = h('div', { class: 'tex-left' }, h('div', { class: 'tex-panel' },
    h('section', {}, h('h3', {}, 'Folders'), places, h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => newFolder() }, 'New folder…'))),
    h('section', {}, h('h3', {}, 'Where the files are'), where, h('div', { class: 'actions' },
      h('button', { type: 'button', onclick: () => commands.run('library.finder') }, 'Show in Finder'), h('button', { type: 'button', onclick: () => commands.run('library.choose') }, 'Change…')))));
  function listFolders() {
    const row = (path, name, depth) => h('li', { style: `--depth: ${depth}`, class: path === place ? 'now' : null },
      h('button', { type: 'button', class: 'title', 'aria-current': path === place ? 'true' : null, onclick: () => { place = path; listFolders(); list(); } }, name),
      h('small', {}, String(all.items.filter((item) => isIn(item, path)).length)),
      path === null ? null : menuButton('⋯', () => [
        { title: 'Rename…', run: () => renameFolder(path) },
        { title: 'New folder inside…', run: () => newFolder(path) },
        { title: 'Show in Finder', run: attempt(() => files.reveal(path)) },
        { title: 'Move to Trash', hint: 'With everything in it', run: () => discardFolder(path) },
      ], { hint: `Actions for ${name}` }));
    places.replaceChildren(row(null, 'All documents', 0), ...all.folders.map((path) => row(path, path.split('/').at(-1), path.split('/').length - 1)));
    where.textContent = all.root;
  }

  // ---- What can be done -----------------------------------------------------------------------------------------------
  const folderChoices = () => [['', 'No folder'], ...all.folders.map((path) => [path, path.replaceAll('/', ' › ')])];
  const refresh = attempt(async () => {
    all = await files.list();
    if (place !== null && !all.folders.includes(place)) place = null;
    listFolders();
    list();
  });
  const pickNew = async (paths) => {
    await refresh();
    if (paths.some((path) => !shown.some((item) => item.path === path))) { place = null; words = search.value = ''; listFolders(); }
    picked = new Set(paths);
    last = paths[0] ?? null;
    list();
    rows.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  };

  const create = attempt(async (text) => {
    const asked = await askText({ title: 'New document', fields: [
      { label: 'Name', value: 'Untitled' },
      ...(text === undefined ? [{ label: 'Start with', value: templates.at(-1).title, options: templates.map(({ title: name }) => [name, name]) }] : []),
      { label: 'Folder', value: place ?? '', options: folderChoices() },
    ] });
    if (!asked) return;
    const content = text ?? templates.find((each) => each.title === asked[1]).text;
    await desk.start(asked[0], content, asked.at(-1));
    shell.open('latex');
  });
  const edit = attempt(async (item) => {
    if (!item || item.text === null) return;
    if (item.path !== desk.path) await desk.open(item.path);
    shell.open('latex');
  });
  const send = attempt(async (kind) => { await desk.flush(); const name = await files.export([...chosen()].map(({ path }) => path), kind); if (name) report(`Exported ${name}.`); });
  const rename = attempt(async (item) => {
    const asked = await askText({ title: 'Rename', confirm: 'Rename', fields: [{ label: 'Name', value: item.name }] });
    if (asked) await pickNew([await desk.move(item.path, { name: asked[0] })]);
  });
  const copy = attempt(async (item) => { await desk.flush(); await pickNew([await files.duplicate(item.path)]); });
  const relocate = attempt(async () => {
    const items = chosen();
    if (!all.folders.length) { report('There are no folders yet. Make one with New folder at the left.'); return; }
    const asked = await askText({ title: items.length === 1 ? `Move “${items[0].name}”` : `Move ${plural(items.length, 'document')}`, confirm: 'Move', fields: [{ label: 'Folder', value: items[0].folder, options: folderChoices() }] });
    if (!asked) return;
    const moved = [];
    try { for (const { path } of items) moved.push(await desk.move(path, { folder: asked[0] })); } finally { await pickNew(moved); }
  });
  const discard = attempt(async () => {
    const items = chosen();
    try { for (const { path } of items) await desk.remove(path, templates.at(-1).text); } finally { await refresh(); }
    report(`${items.length === 1 ? `“${items[0].name}” is` : `${plural(items.length, 'document')} are`} in the Trash. You can take ${items.length === 1 ? 'it' : 'them'} back from there.`);
  });
  const newFolder = attempt(async (inside = place ?? '') => {
    const asked = await askText({ title: inside ? `New folder in ${inside.split('/').at(-1)}` : 'New folder', fields: [{ label: 'Name' }] });
    if (!asked) return;
    place = await files.makeFolder(inside, asked[0]);
    await refresh();
  });
  const renameFolder = attempt(async (path) => {
    const asked = await askText({ title: 'Rename folder', confirm: 'Rename', fields: [{ label: 'Name', value: path.split('/').at(-1) }] });
    if (!asked) return;
    const next = await desk.move(path, { name: asked[0] });
    if (place === path) place = next;
    await refresh();
  });
  const discardFolder = attempt(async (path) => { await desk.remove(path, templates.at(-1).text); await refresh(); report(`“${path.split('/').at(-1)}” is in the Trash.`); });

  for (const command of [
    { id: 'library.new', group: 'File', title: 'New document…', keys: ['Mod+N'], run: () => create() },
    { id: 'library.import', group: 'File', title: 'Import .tex files and PDFs…', about: 'Copies them into the library', keys: ['Mod+Shift+I'], run: async () => { const made = await files.import(place ?? ''); if (made.length) { await pickNew(made); shell.open('library'); report(`Imported ${plural(made.length, 'document')}.`); } } },
    { id: 'library.finder', group: 'File', title: 'Show the library in Finder', run: () => files.reveal() },
    { id: 'library.choose', group: 'File', title: 'Use another folder as library…', run: async () => { await desk.flush(); if (await files.choose()) { desk.leave(); place = null; picked.clear(); await refresh(); } } },
  ]) commands.add(command);
  files.onChanged(() => { refresh(); desk.look(); });
  desk.on('change', () => { if (!pane.hidden) list(); });
  refresh();

  return {
    id: 'library', title: 'Library', pane, left, leftTitle: 'Folders',
    onShown: () => { refresh(); if (!picked.size && desk.path) pickNew([desk.path]); },
    onArranged: count,
    canUndo: () => false, canRedo: () => false, undo() {}, redo() {},
    save: () => ({ sort }),
    open(saved) { sort = Object.hasOwn(SORTS, saved?.sort ?? '') ? saved.sort : 'recent'; order.value = sort; list(); },
  };
}
