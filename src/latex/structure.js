/**
 * The structure of a LaTeX text, found without running TeX: headings, environments, displayed formulas and runs of
 * comments. It says what can be folded away, what the outline lists, and where a graph may be put.
 */

const HEADINGS = ['part', 'chapter', 'section', 'subsection', 'subsubsection', 'paragraph', 'subparagraph'];
const TOKEN = /\\(begin|end)\s*\{([^}]*)\}|\\(part|chapter|section|subsection|subsubsection|paragraph|subparagraph)\*?\s*(?:\[[^\]]*\])?\s*(?=\{)|\\([[\]])/g;
const VERBATIM = new Set(['verbatim', 'verbatim*', 'lstlisting', 'comment', 'Verbatim']);

/** Where a comment starts in a line, or its length: a % counts unless a \ stands before it. */
export function commentStart(line) {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\') i++;
    else if (line[i] === '%') return i;
  }
  return line.length;
}

/** The text between the brace at `at` and its partner, for titles such as {The set $\{a\}$}. */
function braced(text, at) {
  let depth = 0;
  for (let i = at; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(at + 1, i);
  }
  return text.slice(at + 1);
}

/**
 * @typedef {{kind: 'heading' | 'environment' | 'formula' | 'comment' | 'preamble', name: string, title: string, level: number,
 *   line: number, end: number, from: number, to: number}} Block
 *   lines count from 0; `from` is the end of the first line and `to` the end of the last one, which is what folding hides
 */

/** @returns {Block[]} in the order they start */
export function blocks(text) {
  const lines = text.split('\n');
  const starts = [];
  let at = 0;
  for (const line of lines) { starts.push(at); at += line.length + 1; }
  const found = [], open = [], headings = [];
  let formula = null, comment = null, verbatim = null, first = null, begun = false;

  const add = (kind, name, title, line, end, level = 0) => { if (end > line) found.push({ kind, name, title, level, line, end, from: starts[line] + lines[line].length, to: starts[end] + lines[end].length }); };
  /** A section ends before the next heading that is not below it. Empty lines in between stay outside. */
  const closeHeadings = (level, line) => {
    while (headings.length && headings.at(-1).level >= level) {
      const heading = headings.pop();
      let end = line - 1;
      while (end > heading.line && !lines[end].trim()) end--;
      add('heading', heading.name, heading.title, heading.line, end, heading.level);
    }
  };

  lines.forEach((line, number) => {
    const isComment = /^\s*%/.test(line) && !verbatim;
    if (isComment) comment ??= number;
    else if (comment !== null) { add('comment', 'comment', lines[comment].replace(/^\s*%+\s*/, ''), comment, number - 1); comment = null; }
    if (isComment) return;
    const code = verbatim ? line : line.slice(0, commentStart(line));
    for (const match of code.matchAll(TOKEN)) {
      const [whole, side, environment, heading, bracket] = match;
      if (verbatim) {
        if (side !== 'end' || environment !== verbatim.name) continue;
        add('environment', verbatim.name, '', verbatim.line, number);
        verbatim = null;
      } else if (heading) {
        const level = HEADINGS.indexOf(heading);
        closeHeadings(level, number);
        headings.push({ level, line: number, name: heading, title: braced(text, starts[number] + match.index + whole.length) });
      } else if (side === 'begin') {
        if (environment === 'document') { begun = true; if (first !== null) add('preamble', 'preamble', 'Preamble', first, number - 1); }
        if (VERBATIM.has(environment)) verbatim = { name: environment, line: number };
        else open.push({ name: environment, line: number, depth: headings.length });
      } else if (side === 'end') {
        const index = open.findLastIndex(({ name }) => name === environment);
        if (index < 0) continue;
        const { line: start } = open[index];
        open.length = index; // whatever was left open inside is closed too
        if (environment === 'document') closeHeadings(0, number);
        else add('environment', environment, '', start, number);
      } else if (bracket === '[') { if (code[match.index - 1] !== '\\') formula = number; } else if (formula !== null) {
        add('formula', 'formula', '', formula, number);
        formula = null;
      }
    }
    if (first === null && !begun && /\\documentclass/.test(code)) first = number;
  });
  if (comment !== null) add('comment', 'comment', lines[comment].replace(/^\s*%+\s*/, ''), comment, lines.length - 1);
  closeHeadings(0, lines.length);
  return found.sort((a, b) => a.line - b.line || b.end - a.end);
}

/** Headings and slides for the outline. A heading without anything under it is listed too. */
export function outline(text) {
  const list = [];
  let at = 0;
  let skipping = null;
  text.split('\n').forEach((line, number) => {
    const code = line.slice(0, commentStart(line));
    for (const match of code.matchAll(TOKEN)) {
      const [whole, side, environment, heading] = match;
      if (skipping) { if (side === 'end' && environment === skipping) skipping = null; continue; }
      if (side === 'begin' && VERBATIM.has(environment)) skipping = environment;
      else if (side === 'begin' && environment === 'frame') list.push({ line: number, level: 2, name: 'frame', title: /\\frametitle\s*\{/.test(line) ? '' : /^\s*(?:\[[^\]]*\])?\s*\{/.test(code.slice(match.index + whole.length)) ? braced(text, at + match.index + whole.length + code.slice(match.index + whole.length).indexOf('{')) : 'Slide' });
      else if (heading) list.push({ line: number, level: HEADINGS.indexOf(heading), name: heading, title: braced(text, at + match.index + whole.length) });
    }
    at += line.length + 1;
  });
  const least = Math.min(...list.map(({ level }) => level));
  return list.map((entry) => ({ ...entry, depth: entry.level - least, title: plain(entry.title) || 'Untitled' }));
}

/** A title without its commands, for a list. */
const plain = (title) => title.replace(/\\(?:label|ref|footnote)\{[^}]*\}/g, '').replace(/\\[a-zA-Z]+\*?\s*/g, '').replace(/\\(.)|[{}$]/g, '$1').replace(/\s+/g, ' ').trim();
