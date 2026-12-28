/** The text editor of the LaTeX tab, built on CodeMirror: line numbers, colours, folding, completion and error marks. */
import {
  EditorSelection, EditorState, EditorView, HighlightStyle, StreamLanguage, autocompletion, bracketMatching, closeBrackets, closeBracketsKeymap,
  codeFolding, completionKeymap, defaultKeymap, drawSelection, foldEffect, foldGutter, foldService, foldedRanges, highlightActiveLine,
  highlightActiveLineGutter, highlightSelectionMatches, history, historyKeymap, indentUnit, indentWithTab, keymap, lineNumbers, lintGutter,
  openSearchPanel, redo, redoDepth, search, searchKeymap, setDiagnostics, snippet, snippetCompletion, stex, syntaxHighlighting, tags, toggleComment, undo, undoDepth, unfoldAll, unfoldEffect,
} from '../../vendor/codemirror/codemirror.js';
import { included } from './source.js';
import { blocks } from './structure.js';

const colors = HighlightStyle.define([
  { tag: [tags.tagName, tags.keyword, tags.macroName], color: 'var(--select)' },
  { tag: [tags.atom, tags.string, tags.special(tags.string)], color: 'var(--code-name)' },
  { tag: [tags.comment], color: 'var(--code-note)' },
  { tag: [tags.number], color: 'var(--code-number)' },
  { tag: [tags.bracket, tags.brace], color: 'var(--quiet)' },
  { tag: [tags.variableName, tags.name], color: 'var(--text)' },
]);

const theme = EditorView.theme({
  '&': { height: '100%', color: 'var(--text)', backgroundColor: 'var(--ground)', fontSize: '14px' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font)', lineHeight: '1.75', scrollbarWidth: 'thin' },
  '.cm-content': { padding: '18px 0 40vh', caretColor: 'var(--text)' },
  '.cm-line': { padding: '0 24px 0 10px' },
  '.cm-gutters': { backgroundColor: 'var(--ground)', color: 'var(--faint)', border: 'none', fontVariantNumeric: 'tabular-nums' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 6px 0 18px', minWidth: '40px' },
  '.cm-foldGutter .cm-gutterElement': { width: '18px', cursor: 'pointer', textAlign: 'center' },
  '.cm-foldGutter .fold-mark': { color: 'var(--quiet)' },
  '.cm-foldGutter .fold-mark:hover, .cm-foldGutter .fold-mark.closed': { color: 'var(--select)' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--code-line)' },
  '.cm-activeLineGutter': { color: 'var(--text)' },
  '.cm-cursor': { borderLeftColor: 'var(--text)', borderLeftWidth: '2px' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': { background: 'var(--code-picked)' },
  '.cm-selectionMatch': { backgroundColor: 'var(--code-match)' },
  '&.cm-focused .cm-matchingBracket': { backgroundColor: 'var(--code-match)', outline: 'none' },
  '.cm-foldPlaceholder': { background: 'var(--raised)', border: '1px solid var(--edge)', color: 'var(--quiet)', borderRadius: '5px', padding: '0 7px', margin: '0 0 0 8px', cursor: 'pointer', fontSize: '12px' },
  '.cm-foldPlaceholder:hover': { color: 'var(--text)', borderColor: 'var(--select)' },
  '.cm-tooltip': { background: 'var(--raised)', border: '1px solid var(--edge)', borderRadius: '7px', color: 'var(--text)', overflow: 'hidden' },
  '.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--font)', maxHeight: '14em' },
  '.cm-tooltip-autocomplete > ul > li': { padding: '6px 14px' },
  '.cm-tooltip-autocomplete ul li[aria-selected]': { background: 'var(--picked)', color: 'var(--text)' },
  '.cm-completionIcon': { display: 'none' },
  '.cm-panels': { background: 'var(--panel)', color: 'var(--text)', borderColor: 'var(--line)' },
  '.cm-textfield': { background: 'var(--ground)', border: '1px solid var(--line)', borderRadius: '5px', fontSize: '13px' },
  '.cm-button': { background: 'var(--raised)', border: '1px solid var(--line)', borderRadius: '5px', color: 'var(--text)', fontSize: '13px' },
  '.cm-searchMatch': { backgroundColor: 'rgb(240 194 116 / 0.3)' },
  '.cm-searchMatch-selected': { backgroundColor: 'rgb(240 194 116 / 0.6)' },
  '.cm-lint-marker': { width: '0.8em', height: '0.8em' },
  '.cm-gutter-lint': { width: '1.1em' },
  '.cm-diagnostic': { padding: '6px 10px' },
}, { dark: true });

// Blocks are found once for each version of the text and shared by the gutter, the commands and the outline.
const known = new WeakMap();
export function blocksOf(state) {
  if (!known.has(state.doc)) known.set(state.doc, blocks(state.doc.toString()));
  return known.get(state.doc);
}
const startingAt = (state, at) => blocksOf(state).find(({ from }) => state.doc.lineAt(from).from === at) ?? null;

const COMMANDS = ('alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta kappa lambda mu nu xi pi rho sigma tau phi varphi chi psi omega '
  + 'Gamma Delta Theta Lambda Xi Pi Sigma Phi Psi Omega infty partial nabla cdot times div pm mp leq geq neq approx equiv sim cong propto subset subseteq supset in notin '
  + 'cup cap setminus emptyset forall exists neg land lor implies iff to mapsto rightarrow leftarrow Rightarrow Leftarrow leftrightarrow uparrow downarrow '
  + 'sin cos tan arcsin arccos arctan sinh cosh tanh ln log exp lim max min sup inf det dim ker gcd ldots cdots vdots ddots quad qquad '
  + 'left right big Big bigg Bigg item centering noindent newpage clearpage maketitle tableofcontents today hline toprule midrule bottomrule displaystyle limits').split(' ');
const WITH_GAPS = [
  'frac{#{top}}{#{bottom}}', 'sqrt{#{}}', 'sum_{#{i=1}}^{#{n}}', 'prod_{#{i=1}}^{#{n}}', 'int_{#{a}}^{#{b}}', 'binom{#{n}}{#{k}}', 'text{#{}}', 'mathbb{#{R}}', 'mathcal{#{}}', 'mathbf{#{}}', 'mathrm{#{}}',
  'vec{#{}}', 'hat{#{}}', 'bar{#{}}', 'dot{#{}}', 'overline{#{}}', 'underline{#{}}', 'textbf{#{}}', 'textit{#{}}', 'emph{#{}}', 'texttt{#{}}', 'section{#{}}', 'subsection{#{}}', 'subsubsection{#{}}',
  'paragraph{#{}}', 'label{#{}}', 'ref{#{}}', 'eqref{#{}}', 'cite{#{}}', 'footnote{#{}}', 'href{#{address}}{#{text}}', 'url{#{}}', 'caption{#{}}', 'usepackage{#{}}', 'includegraphics[width=#{0.7}\\textwidth]{#{graph-1}}',
];
const ENVIRONMENTS = ['align', 'align*', 'equation', 'equation*', 'gather', 'gather*', 'itemize', 'enumerate', 'description', 'figure', 'table', 'tabular', 'center', 'quote', 'pmatrix', 'bmatrix', 'vmatrix', 'cases', 'array', 'theorem', 'lemma', 'definition', 'proof', 'abstract', 'verbatim', 'tikzpicture', 'frame', 'minipage', 'multicols'];
const commandOptions = [
  ...COMMANDS.map((name) => ({ label: `\\${name}`, type: 'keyword' })),
  ...WITH_GAPS.map((text) => snippetCompletion(`\\${text}`, { label: `\\${/^\w+/.exec(text)[0]}`, type: 'function' })),
  ...ENVIRONMENTS.map((name) => snippetCompletion(`\\begin{${name}}\n\t#{}\n\\end{${name}}`, { label: `\\begin{${name}}`, type: 'type' })),
];

function complete(context) {
  const text = () => context.state.doc.toString();
  const reference = context.matchBefore(/\\(?:ref|eqref|autoref|cref|pageref)\{[^}]*/);
  if (reference) return { from: reference.from + reference.text.indexOf('{') + 1, options: [...new Set([...text().matchAll(/\\label\{([^}]*)\}/g)].map(([, name]) => name))].map((label) => ({ label })) };
  const graph = context.matchBefore(/\\includegraphics(?:\[[^\]]*\])?\{[^}]*/);
  if (graph) return { from: graph.from + graph.text.lastIndexOf('{') + 1, options: [...new Set(included(text()).map(({ name }) => name))].filter(Boolean).map((label) => ({ label })) };
  const command = context.matchBefore(/\\[a-zA-Z]*(?:\{[a-z*]*)?/);
  if (!command || (command.text === '\\' && !context.explicit)) return null;
  return { from: command.from, options: commandOptions, validFor: /^\\[a-zA-Z]*(\{[a-z*]*)?$/ };
}

function foldMark(open) {
  const mark = document.createElement('span');
  mark.className = `fold-mark${open ? '' : ' closed'}`;
  mark.textContent = open ? '▾' : '▸';
  mark.title = open ? 'Minimise' : 'Show again';
  return mark;
}

/** @param {{parent: HTMLElement, onChange: () => void, onMove: () => void}} parts */
export function createEditor({ parent, onChange, onMove }) {
  const extensions = [
    lineNumbers(), foldGutter({ markerDOM: foldMark }), lintGutter(), highlightActiveLine(), highlightActiveLineGutter(), history(), drawSelection(),
    foldService.of((state, start) => { const block = startingAt(state, start); return block && { from: block.from, to: block.to }; }),
    codeFolding({
      preparePlaceholder: (state, { from, to }) => state.doc.lineAt(to).number - state.doc.lineAt(from).number,
      placeholderDOM(view, onclick, hidden) {
        const mark = document.createElement('span');
        mark.className = 'cm-foldPlaceholder';
        mark.textContent = `… ${hidden} ${hidden === 1 ? 'line' : 'lines'}`;
        mark.title = 'Show again';
        mark.onclick = onclick;
        return mark;
      },
    }),
    StreamLanguage.define(stex), syntaxHighlighting(colors), theme, bracketMatching(), closeBrackets(), indentUnit.of('  '), highlightSelectionMatches(), search({ top: true }),
    autocompletion({ override: [complete], icons: false }),
    EditorView.lineWrapping, EditorState.tabSize.of(2), EditorState.allowMultipleSelections.of(true),
    EditorView.contentAttributes.of({ 'aria-label': 'LaTeX text', spellcheck: 'true', autocapitalize: 'off' }),
    // Mod+Enter belongs to Compile, so CodeMirror must not use it for a new line.
    keymap.of([...closeBracketsKeymap, ...defaultKeymap.filter(({ key }) => key !== 'Mod-Enter'), ...searchKeymap, ...historyKeymap, ...completionKeymap, indentWithTab]),
    EditorView.updateListener.of((update) => {
      if (update.docChanged || update.transactions.some((transaction) => transaction.effects.some((effect) => effect.is(foldEffect) || effect.is(unfoldEffect)))) onChange(update.docChanged);
      if (update.selectionSet || update.docChanged) onMove();
    }),
  ];
  const view = new EditorView({ parent, state: EditorState.create({ extensions }) });
  view.dom.dataset.keys = 'own';

  const isFolded = (block) => {
    let found = false;
    foldedRanges(view.state).between(block.from, block.from, (from, to) => { if (from === block.from && to === block.to) found = true; });
    return found;
  };
  const setFolded = (list, folded) => view.dispatch({ effects: list.filter((block) => isFolded(block) !== folded).map((block) => (folded ? foldEffect : unfoldEffect).of({ from: block.from, to: block.to })) });

  const editor = {
    view,
    get text() { return view.state.doc.toString(); },
    get at() { return view.state.selection.main.head; },
    get line() { return view.state.doc.lineAt(view.state.selection.main.head).number; },
    focus: () => view.focus(),
    undo: () => undo(view), redo: () => redo(view), canUndo: () => undoDepth(view.state) > 0, canRedo: () => redoDepth(view.state) > 0,
    find: () => openSearchPanel(view),
    comment: () => { toggleComment(view); view.focus(); },

    /** Start again with another text. Folds are given as numbers of lines, counted from 0. */
    open(text, { folds = [], at = 0 } = {}) {
      view.setState(EditorState.create({ doc: text, extensions, selection: { anchor: Math.min(at, text.length) } }));
      setFolded(blocksOf(view.state).filter(({ line }) => folds.includes(line)), true);
    },
    folds: () => blocksOf(view.state).filter(isFolded).map(({ line }) => line),

    /** Change the text; `cursor` is a place in the new text. */
    apply(edits, { cursor, show = false, focus = false } = {}) {
      const changes = [edits].flat().filter(Boolean);
      if (!changes.length) return;
      view.dispatch({ changes, ...(cursor !== undefined && { selection: { anchor: cursor } }), ...(show && { scrollIntoView: true }), userEvent: 'input' });
      if (focus) view.focus();
    },

    /** Put text around what is selected, or take it away again when it is there already. */
    wrap(before, after) {
      view.dispatch(view.state.changeByRange(({ from, to }) => {
        const { doc } = view.state;
        if (doc.sliceString(from - before.length, from) === before && doc.sliceString(to, to + after.length) === after) {
          return { changes: [{ from: from - before.length, to: from }, { from: to, to: to + after.length }], range: EditorSelection.range(from - before.length, to - before.length) };
        }
        return { changes: [{ from, insert: before }, { from: to, insert: after }], range: EditorSelection.range(from + before.length, to + before.length) };
      }), { scrollIntoView: true, userEvent: 'input' });
      view.focus();
    },

    /** Make the current line a heading of this kind, or plain text with null. */
    heading(kind) {
      const { doc } = view.state, line = doc.lineAt(editor.at);
      const now = /^(\s*)\\(?:part|chapter|section|subsection|subsubsection|paragraph)\*?\{(.*)\}\s*$/.exec(line.text);
      const words = now ? now[2] : line.text.trim();
      const insert = kind ? `\\${kind}{${words}}` : words;
      view.dispatch({ changes: { from: line.from, to: line.to, insert }, selection: { anchor: line.from + (kind ? insert.length - 1 : insert.length) }, scrollIntoView: true, userEvent: 'input' });
      view.focus();
    },

    /** Each selected line becomes an item of a list. */
    list(kind) {
      const { doc, selection } = view.state, first = doc.lineAt(selection.main.from), last = doc.lineAt(selection.main.to);
      const lines = doc.sliceString(first.from, last.to).split('\n').filter((line) => line.trim());
      const items = (lines.length ? lines : ['']).map((line) => `  \\item ${line.trim()}`).join('\n');
      const insert = `\\begin{${kind}}\n${items}\n\\end{${kind}}`;
      view.dispatch({ changes: { from: first.from, to: last.to, insert }, selection: { anchor: first.from + insert.length - `\n\\end{${kind}}`.length }, scrollIntoView: true, userEvent: 'input' });
      view.focus();
    },

    /** A block with gaps to fill in, such as \begin{align} … Tab goes to the next gap. */
    block(template) {
      const { doc, selection } = view.state, { from, to } = selection.main, line = doc.lineAt(from);
      const alone = !line.text.trim();
      const picked = doc.sliceString(from, to);
      const text = `${alone ? '' : '\n'}${picked ? template.replace(/#\{[^}]*\}/, () => picked.replaceAll('#{', '# {')) : template}`;
      const at = alone || picked ? from : line.to;
      snippet(text)(view, null, picked ? from : at, picked ? to : at);
      view.focus();
    },

    goTo(line) {
      const { doc } = view.state, target = doc.line(Math.max(1, Math.min(doc.lines, line)));
      const hiding = blocksOf(view.state).filter((block) => block.line + 1 < target.number && block.end + 1 >= target.number);
      setFolded(hiding, false);
      view.dispatch({ selection: { anchor: target.from }, effects: EditorView.scrollIntoView(target.from, { y: 'start', yMargin: 60 }) });
      view.focus();
    },

    /** Mark lines with messages from TeX. */
    mark(messages) {
      const { doc } = view.state;
      view.dispatch(setDiagnostics(view.state, messages.filter(({ line }) => line && line <= doc.lines).map(({ line, message, hint, severity }) => {
        const { from, to } = doc.line(line);
        return { from, to, severity, message: hint ? `${message}. ${hint}` : message };
      })));
    },

    // Folding.
    get blocks() { return blocksOf(view.state).map((block) => ({ ...block, folded: isFolded(block) })); },
    /** @param {(block: object) => boolean} which */
    fold(which, folded = true) { setFolded(blocksOf(view.state).filter(which), folded); },
    foldHere() {
      const line = editor.line - 1;
      const around = blocksOf(view.state).filter((block) => block.line <= line && block.end >= line);
      const shut = around.find(isFolded);
      if (shut) setFolded([shut], false); else if (around.length) setFolded([around.at(-1)], true);
      if (!shut && around.length) view.dispatch({ selection: { anchor: around.at(-1).from } });
    },
    unfoldAll: () => unfoldAll(view),
  };
  return editor;
}
