/**
 * Bundles the parts of CodeMirror that the LaTeX tab uses into one module, so that the app itself needs no build step.
 *
 *   npm install --prefix <folder> esbuild @codemirror/{state,view,commands,language,search,lint,autocomplete,legacy-modes}
 *   node tools/pack-editor.mjs <folder> vendor/codemirror
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const [, , folder, out] = process.argv;
if (!out) throw new Error('usage: node tools/pack-editor.mjs <folder with node_modules> <out>');
const { build } = createRequire(join(resolve(folder), 'package.json'))('esbuild');

const PARTS = {
  '@codemirror/state': ['EditorState', 'EditorSelection', 'StateField', 'StateEffect', 'Compartment', 'Prec'],
  '@codemirror/view': ['EditorView', 'keymap', 'lineNumbers', 'highlightActiveLine', 'highlightActiveLineGutter', 'drawSelection', 'placeholder'],
  '@codemirror/commands': ['defaultKeymap', 'history', 'historyKeymap', 'indentWithTab', 'undo', 'redo', 'undoDepth', 'redoDepth', 'toggleComment'],
  '@codemirror/language': ['StreamLanguage', 'HighlightStyle', 'syntaxHighlighting', 'bracketMatching', 'indentUnit', 'foldGutter', 'foldService', 'codeFolding', 'foldEffect', 'unfoldEffect', 'foldedRanges', 'foldCode', 'unfoldCode', 'unfoldAll'],
  '@codemirror/search': ['searchKeymap', 'openSearchPanel', 'highlightSelectionMatches', 'search'],
  '@codemirror/lint': ['setDiagnostics', 'lintGutter'],
  '@codemirror/autocomplete': ['autocompletion', 'completionKeymap', 'closeBrackets', 'closeBracketsKeymap', 'snippetCompletion', 'snippet'],
  '@codemirror/legacy-modes/mode/stex': ['stex'],
  '@lezer/highlight': ['tags'],
};
const contents = Object.entries(PARTS).map(([from, names]) => `export { ${names.join(', ')} } from '${from}';`).join('\n');
const result = await build({ stdin: { contents, resolveDir: resolve(folder) }, bundle: true, minify: true, format: 'esm', target: 'es2022', write: false, legalComments: 'none' });
writeFileSync(join(out, 'codemirror.js'), result.outputFiles[0].contents);

const packages = ['@codemirror/state', '@codemirror/view', '@codemirror/commands', '@codemirror/language', '@codemirror/search', '@codemirror/lint', '@codemirror/autocomplete', '@codemirror/legacy-modes', '@lezer/common', '@lezer/highlight', '@lezer/lr', '@marijn/find-cluster-break', 'crelt', 'style-mod', 'w3c-keyname'];
const read = (name, file) => readFileSync(join(folder, 'node_modules', name, file), 'utf8');
const versions = packages.map((name) => `- ${name} ${JSON.parse(read(name, 'package.json')).version}`).join('\n');
writeFileSync(join(out, 'README.md'), `# CodeMirror 6\n\nThe text editor of the LaTeX tab, bundled into one file by \`tools/pack-editor.mjs\`. MIT licence, see LICENSE.\nHomepage: https://codemirror.net\n\n${versions}\n`);
writeFileSync(join(out, 'LICENSE'), read('@codemirror/view', 'LICENSE'));
console.log(`${(result.outputFiles[0].contents.length / 1024).toFixed(0)} KB`);
