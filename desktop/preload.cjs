/** The only things that the pages can ask of the Mac. */
const { contextBridge, ipcRenderer } = require('electron');

const ask = (channel) => async (...data) => {
  const { value, error } = await ipcRenderer.invoke(channel, ...data);
  if (error) throw new Error(error);
  return value;
};
const on = (channel) => (listener) => { ipcRenderer.on(channel, (_, ...data) => listener(...data)); };
const names = ['list', 'read', 'readPdf', 'extras', 'create', 'save', 'saveOutput', 'makeFolder', 'move', 'duplicate', 'remove', 'export', 'import', 'reveal', 'choose'];

contextBridge.exposeInMainWorld('mathlabDesktop', {
  library: { ...Object.fromEntries(names.map((name) => [name, ask(`library:${name}`)])), onChanged: on('library:changed') },
  onCommand: on('command'),
  onFullScreen: on('window:full'),
  /** `write` is waited for before the window closes. */
  onClosing: (write) => { ipcRenderer.on('window:closing', async () => { try { await write(); } finally { ipcRenderer.send('window:written'); } }); },
});
