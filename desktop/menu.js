/** The menu bar. Its entries run the same commands as the menus in the window, by their ids. */
export function menuTemplate(run) {
  const item = (label, id, accelerator) => ({ label, accelerator, click: () => run(id) });
  const line = { type: 'separator' };
  return [
    { label: 'MathLab', submenu: [{ role: 'about' }, line, { role: 'services' }, line, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, line, { role: 'quit' }] },
    { label: 'File', submenu: [
      item('New Document…', 'library.new', 'Cmd+N'), item('Open Library', 'tab.library', 'Alt+6'), item('Import…', 'library.import', 'Cmd+Shift+I'), line,
      item('Open Project…', 'file.open', 'Cmd+O'), item('Save Project to a File…', 'file.save'), line,
      item('Show Library in Finder', 'library.finder'), line, { role: 'close' },
    ] },
    // Undo goes to the tab in use, which has a history of its own.
    { label: 'Edit', submenu: [item('Undo', 'edit.undo', 'Cmd+Z'), item('Redo', 'edit.redo', 'Cmd+Shift+Z'), line, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [
      ...[['space', '3D'], ['plane', '2D'], ['nodes', 'Nodes'], ['calculator', 'Calculator'], ['latex', 'LaTeX']].map(([id, label], i) => item(label, `tab.${id}`, `Alt+${i + 1}`)), line,
      item('Split', 'view.split', 'Cmd+\\'), item('Left Panel', 'view.objects'), item('Right Panel', 'view.properties'), item('Appearance', 'view.appearance'), item('Search Commands…', 'app.commands', 'Cmd+K'), line, { role: 'togglefullscreen' },
    ] },
    { role: 'windowMenu' },
  ];
}
