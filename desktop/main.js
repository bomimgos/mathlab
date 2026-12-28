/** The Mac app: a window around the same pages that a browser shows, with a folder on the disk for the library. */
import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, shell } from 'electron';
import { mkdirSync, readFileSync, watch, writeFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zip } from '../src/core/zip.js';
import { LibraryFiles } from './files.js';
import { menuTemplate } from './menu.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const SCHEME = 'mathlab', HOME = `${SCHEME}://app/index.html`;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.py': 'text/plain; charset=utf-8', '.zip': 'application/zip',
};
const PUBLIC = ['index.html', 'styles.css', 'src', 'vendor'];

// Tests run with folders of their own.
if (process.env.MATHLAB_DATA) app.setPath('userData', resolve(process.env.MATHLAB_DATA));
if (!app.requestSingleInstanceLock()) app.quit(); // two copies would write to one library

// A scheme of its own gives the pages what they need and file:// lacks: modules, workers, storage and fetch.
protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);

async function serve(request) {
  try {
    const { host, pathname } = new URL(request.url);
    const file = resolve(ROOT, `.${decodeURIComponent(pathname)}`);
    if (host !== 'app' || !PUBLIC.includes(file.slice(ROOT.length + 1).split(sep)[0])) throw new Error('not found');
    return new Response(await readFile(file), { headers: { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' } });
  } catch { return new Response('Not found', { status: 404 }); }
}

// ---- Settings ------------------------------------------------------------------------------------------------------------
const settingsFile = () => join(app.getPath('userData'), 'settings.json');
function settings() { try { return JSON.parse(readFileSync(settingsFile(), 'utf8')); } catch { return {}; } }
function remember(patch) { mkdirSync(app.getPath('userData'), { recursive: true }); writeFileSync(settingsFile(), JSON.stringify({ ...settings(), ...patch })); }

// ---- Library ---------------------------------------------------------------------------------------------------------------
let window = null, library = null, watcher = null, timer = null;
const tell = (channel, ...data) => { if (window && !window.isDestroyed()) window.webContents.send(channel, ...data); };

function openLibrary(root) {
  library = new LibraryFiles(root, { trash: (path) => shell.trashItem(path) });
  mkdirSync(library.root, { recursive: true });
  watcher?.close();
  // One save makes several events. The page reads the folder once, a moment after the last of them.
  watcher = watch(library.root, { recursive: true }, () => { clearTimeout(timer); timer = setTimeout(() => tell('library:changed'), 250); });
  watcher.on('error', () => watcher.close());
}

const LIBRARY = ['list', 'read', 'readPdf', 'extras', 'create', 'save', 'saveOutput', 'makeFolder', 'move', 'duplicate', 'remove'];
const ENDINGS = { pdf: 'pdf', tex: 'tex', all: 'zip' };

/** Export to a place that the person picks. @returns {Promise<string | null>} its name, or null when they changed their mind */
async function exportItems(paths, kind) {
  const files = await library.collect(paths, kind);
  if (!files.length) throw new Error(kind === 'pdf' ? 'There is no PDF yet. Open the document and press Compile.' : 'There is no text to export.');
  const downloads = app.getPath('downloads');
  if (kind === 'all' || files.length === 1) {
    const name = kind === 'all' ? `${paths.length === 1 ? basename(paths[0], extname(paths[0])) : 'MathLab documents'}.zip` : files[0][0];
    const { filePath } = await dialog.showSaveDialog(window, { defaultPath: join(downloads, name), filters: [{ name: ENDINGS[kind].toUpperCase(), extensions: [ENDINGS[kind]] }] });
    if (!filePath) return null;
    await writeFile(filePath, kind === 'all' ? zip(files) : files[0][1]);
    return basename(filePath);
  }
  const { filePaths: [folder] } = await dialog.showOpenDialog(window, { defaultPath: downloads, buttonLabel: 'Export here', message: `Choose a folder for ${files.length} files`, properties: ['openDirectory', 'createDirectory'] });
  if (!folder) return null;
  for (const [name, content] of files) {
    // Never over a file that is there already.
    for (let number = 1; ; number++) {
      const next = number === 1 ? name : name.replace(/(\.[^.]*)$/, ` ${number}$1`);
      try { await writeFile(join(folder, next), content, { flag: 'wx' }); break; } catch (error) { if (error.code !== 'EEXIST') throw error; }
    }
  }
  return `${files.length} files in ${basename(folder)}`;
}

/** Errors cross to the page as plain messages, without the name of the channel that Electron would put before them. */
const answer = (channel, run) => ipcMain.handle(channel, async (event, ...data) => {
  if (!event.senderFrame?.url.startsWith(`${SCHEME}://app/`)) return { error: 'Not allowed' };
  try { return { value: await run(...data) }; } catch (error) { return { error: error.code === 'EPERM' || error.code === 'EACCES' ? 'macOS does not let MathLab use this folder. Allow it in System Settings, Privacy & Security, Files and Folders.' : error.message }; }
});
for (const name of LIBRARY) answer(`library:${name}`, (...data) => library[name](...data));
answer('library:export', exportItems);
answer('library:import', async (folder) => {
  const { filePaths } = await dialog.showOpenDialog(window, { buttonLabel: 'Import', message: 'Copies .tex and PDF files into the library', properties: ['openFile', 'multiSelections'], filters: [{ name: 'LaTeX and PDF', extensions: ['tex', 'pdf'] }] });
  return library.import(filePaths, folder);
});
answer('library:reveal', (path) => { if (path) shell.showItemInFolder(library.at(path)); else return shell.openPath(library.root); });
answer('library:choose', async () => {
  const { filePaths: [root] } = await dialog.showOpenDialog(window, { defaultPath: library.root, buttonLabel: 'Use this folder', message: 'Choose the folder that holds your library. Nothing is moved.', properties: ['openDirectory', 'createDirectory'] });
  if (!root) return false;
  openLibrary(root);
  remember({ library: library.root });
  return true;
});

// ---- Window ------------------------------------------------------------------------------------------------------------------
function createWindow() {
  const { bounds } = settings();
  window = new BrowserWindow({
    width: 1440, height: 900, ...bounds, minWidth: 900, minHeight: 600, show: false, title: 'MathLab', backgroundColor: '#17191c',
    titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 17 },
    webPreferences: { preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  window.once('ready-to-show', () => window.show());
  for (const [event, on] of [['enter-full-screen', true], ['leave-full-screen', false]]) window.on(event, () => tell('window:full', on));
  // Everything is written before the window goes. A page that hangs is not waited for longer than three seconds.
  let written = false;
  window.on('close', (event) => {
    remember({ bounds: window.getNormalBounds() });
    if (written) return;
    event.preventDefault();
    const go = () => { if (written) return; written = true; clearTimeout(limit); if (!window.isDestroyed()) window.close(); if (quitting) app.quit(); };
    const limit = setTimeout(go, 3000);
    ipcMain.once('window:written', go);
    tell('window:closing');
  });
  window.on('closed', () => { window = null; });
  window.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.session.setPermissionRequestHandler((_, permission, decide) => decide(['clipboard-sanitized-write', 'clipboard-read'].includes(permission)));
  window.loadURL(HOME);
}

let quitting = false;
app.on('before-quit', () => { quitting = true; });
app.on('second-instance', () => { if (window) { if (window.isMinimized()) window.restore(); window.focus(); } });
app.on('activate', () => { if (!window && app.isReady()) createWindow(); });
app.on('window-all-closed', () => app.quit());

// Not with await: Electron is ready only once this file has run to its end.
app.whenReady().then(() => {
  protocol.handle(SCHEME, serve);
  const standard = process.env.MATHLAB_LIBRARY ?? join(app.getPath('documents'), 'MathLab');
  try { openLibrary(process.env.MATHLAB_LIBRARY ?? settings().library ?? standard); } catch { openLibrary(standard); } // for example on a disk that is not connected
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate((id) => tell('command', id))));
  createWindow();
});
