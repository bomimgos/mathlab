import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readLog } from '../src/latex/log.js';
import { blockPlace, documentClass, figureBlock, included, insertBlock, pageSettings, setPage, setWidth, usePackage } from '../src/latex/source.js';
import { blocks, outline } from '../src/latex/structure.js';

const TEXT = String.raw`\documentclass[11pt,a4paper]{article}
\usepackage{amsmath}

\begin{document}
\section{First}
Text with 50\% \begin{it}x\end{it}
\subsection{Part $\{a\}$}
\begin{align}
  a &= b \\[2pt]
  c &= d
\end{align}

\section*{Second}
\[
  x
\]
% one
% two \section{no}
\begin{verbatim}
\section{also no}
\end{verbatim}
\end{document}
`;
const apply = (text, edits) => [edits].flat().toSorted((a, b) => b.from - a.from).reduce((now, { from, to, insert }) => now.slice(0, from) + insert + now.slice(to), text);

test('blocks that can be folded', () => {
  const found = blocks(TEXT).map(({ kind, name, line, end }) => [kind, name, line, end]);
  assert.deepEqual(found, [
    ['preamble', 'preamble', 0, 2], ['heading', 'section', 4, 10], ['heading', 'subsection', 6, 10], ['environment', 'align', 7, 10],
    ['heading', 'section', 12, 20], ['formula', 'formula', 13, 15], ['comment', 'comment', 16, 17], ['environment', 'verbatim', 18, 20],
  ]);
  const align = blocks(TEXT).find(({ name }) => name === 'align');
  assert.equal(TEXT.slice(align.from, align.to).trim().startsWith('a &= b'), true);
  assert.ok(TEXT.slice(0, align.to).endsWith('\\end{align}'));
});

test('half typed text does not break the structure', () => {
  for (const text of ['', '\\section{', '\\begin{align', '\\end{x}', '\\begin{a}\\begin{b}\\end{a}', '\\[', '\\]', '%', '\\']) assert.ok(Array.isArray(blocks(text)) && Array.isArray(outline(text)));
});

test('the outline', () => {
  assert.deepEqual(outline(TEXT).map(({ title, depth, line }) => [title, depth, line]), [['First', 0, 4], ['Part {a}', 1, 6], ['Second', 0, 12]]);
});

test('blocks go to a place where they work', () => {
  const end = TEXT.indexOf('\\end{document}');
  assert.equal(blockPlace(TEXT, 5), end); // not into the preamble
  assert.equal(blockPlace(TEXT, TEXT.length), end);
  assert.equal(blockPlace(TEXT, TEXT.indexOf('c &= d')), TEXT.indexOf('\\end{align}') + 11); // not into a formula
  assert.equal(blockPlace(TEXT, TEXT.indexOf('with 50')), TEXT.indexOf('\n\\subsection'));
});

test('several graphs in a row stay in order and apart', () => {
  let text = '\\documentclass{article}\n\\begin{document}\nHello there.\nMore.\n\\end{document}\n';
  let cursor = text.indexOf('there');
  for (const name of ['graph-1', 'graph-2', 'graph-3']) {
    const edit = insertBlock(text, cursor, figureBlock(name));
    text = apply(text, edit);
    ({ cursor } = edit);
  }
  assert.deepEqual(included(text).map(({ name }) => name), ['graph-1', 'graph-2', 'graph-3']);
  assert.equal(text.match(/\\begin\{figure\}/g).length, 3);
  assert.ok(blocks(text).filter(({ name }) => name === 'figure').every(({ line }, i, all) => !i || line > all[i - 1].end + 1), text);
  assert.ok(text.indexOf('Hello') < text.indexOf('graph-1') && text.indexOf('graph-3') < text.indexOf('More.'), text);
  assert.doesNotMatch(text, /\n\n\n/);
});

test('a graph put at the start of an unfinished text', () => {
  for (const [text, at] of [['', 0], ['abc', 3], ['\\begin{document}\\end{document}', 16], ['a\n\nb', 2]]) {
    const { from, to, insert, cursor } = insertBlock(text, at, 'X');
    const made = text.slice(0, from) + insert + text.slice(to);
    assert.ok(cursor <= made.length && cursor > made.indexOf('X'), JSON.stringify([text, made, cursor]));
  }
});

test('packages are loaded once', () => {
  assert.equal(usePackage(TEXT, 'amsmath'), null);
  assert.match(apply(TEXT, usePackage(TEXT, 'graphicx')), /\{amsmath\}\n\\usepackage\{graphicx\}\n/);
  assert.match(apply('\\documentclass{article}\n% \\usepackage{graphicx}\n\\begin{document}', usePackage('\\documentclass{article}\n% \\usepackage{graphicx}\n\\begin{document}', 'graphicx')), /^\\documentclass\{article\}\n\\usepackage/);
  assert.equal(documentClass(TEXT), 'article');
});

test('page settings can be set and taken back', () => {
  assert.deepEqual(pageSettings(TEXT), { size: '11pt', font: '', margin: '', spacing: '', numbers: '' });
  let text = TEXT;
  const wanted = { size: '12pt', font: 'helvet', margin: '2cm', spacing: '1.3', numbers: 'empty' };
  for (const [name, value] of Object.entries(wanted)) text = apply(text, setPage(text, name, value));
  assert.deepEqual(pageSettings(text), wanted);
  assert.match(text, /\\documentclass\[12pt,a4paper\]\{article\}/);
  for (const [name, value] of Object.entries({ size: '11pt', font: '', margin: '', spacing: '', numbers: '' })) text = apply(text, setPage(text, name, value));
  assert.equal(text, TEXT);
  assert.equal(pageSettings('no preamble'), null);
});

test('the width of a graph', () => {
  const text = figureBlock('graph-1') + '\n\\includegraphics[angle=90]{graph-1}\\includegraphics{graph-2.pdf}';
  assert.equal(included(text)[0].width, 0.7);
  assert.equal(included(text)[2].name, 'graph-2');
  const made = apply(text, setWidth(text, 'graph-1', 0.5));
  assert.deepEqual(included(made).map(({ options }) => options), ['width=0.5\\textwidth', 'width=0.5\\textwidth,angle=90', '']);
});

test('TeX messages in plain words', () => {
  const log = ['./main.tex:12: Undefined control sequence.', 'l.12 Hello \\foo', '               world', './main.tex:14: Missing $ inserted.', '<inserted text>', 'l.14 x^', '', './main.tex:14: Missing $ inserted.', 'l.14 x^2', "./main.tex:3: LaTeX Error: File `bbold.sty' not found.",
    "LaTeX Warning: Reference `fig:x' on page 1 undefined on input line 20."].join('\n');
  assert.deepEqual(readLog(log).map(({ line, message, severity }) => [line, message, severity]), [
    [12, 'Unknown command \\foo', 'error'], [14, 'Mathematics outside of $…$', 'error'], [3, 'The package bbold is not part of this app', 'error'], [20, 'No \\label is called fig:x', 'warning'],
  ]);
});
