/** Changes to a LaTeX text as { from, to, insert } edits: putting blocks in a good place, packages, and page settings. */
import { blocks, commentStart } from './structure.js';

/** The part of the text with comments blanked out, so that a search finds only what TeX sees. */
export const visible = (text) => text.split('\n').map((line) => { const at = commentStart(line); return line.slice(0, at) + ' '.repeat(line.length - at); }).join('\n');

const NEVER_INSIDE = /^(figure|table|wrapfigure|tikzpicture|equation|align|gather|multline|eqnarray|tabular|array|verbatim|lstlisting|comment|pmatrix|bmatrix|cases|displaymath|math)\*?$/;

/**
 * Where a block goes that was asked for at `at`: not into the preamble, not after the end, not into the middle of a
 * line, a formula or another figure. Several blocks in a row therefore land one after the other.
 */
export function blockPlace(text, at) {
  const code = visible(text);
  const begin = /\\begin\s*\{document\}/.exec(code);
  const end = /\\end\s*\{document\}/.exec(code);
  const first = begin ? begin.index + begin[0].length : 0;
  const last = end ? end.index : text.length;
  if (at < first || at > last) return last;
  // The outermost block that must not be cut in two.
  for (const block of blocks(text)) {
    const start = text.lastIndexOf('\n', block.from - 1) + 1;
    if (at > start && at <= block.to && (block.kind === 'formula' || (block.kind === 'environment' && NEVER_INSIDE.test(block.name)))) return block.to;
  }
  const lineEnd = text.indexOf('\n', at);
  const lineStart = text.lastIndexOf('\n', at - 1) + 1;
  if (!text.slice(lineStart, lineEnd < 0 ? undefined : lineEnd).trim()) return at;
  return Math.min(last, lineEnd < 0 ? text.length : lineEnd);
}

/** Put a block on lines of its own. Returns the edit and where the cursor goes, which is the line after the block. */
export function insertBlock(text, at, block) {
  const place = blockPlace(text, at);
  const before = text.slice(0, place), after = text.slice(place);
  const head = !before || /\n[ \t]*\n[ \t]*$/.test(before) ? '' : /\n[ \t]*$/.test(before) ? '\n' : '\n\n';
  const tail = /^[ \t]*\n[ \t]*\n/.test(after) ? '' : /^[ \t]*\n/.test(after) ? '\n' : '\n\n';
  const insert = `${head}${block.trim()}${tail}`;
  // Leave the cursor on the empty line below, so that the next block follows this one.
  const cursor = place + insert.length + (tail === '' ? after.indexOf('\n') + 1 : tail === '\n' ? after.indexOf('\n') : 0);
  return { from: place, to: place, insert, cursor: tail === '\n\n' ? place + insert.length - 1 : cursor };
}

/** The edit that loads a package, or null when the text loads it already. */
export function usePackage(text, name, options = '') {
  const code = visible(text);
  const begin = code.search(/\\begin\s*\{document\}/);
  const head = begin < 0 ? code : code.slice(0, begin);
  if ([...head.matchAll(/\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/g)].some(([, list]) => list.split(',').some((each) => each.trim() === name))) return null;
  const packages = [...head.matchAll(/\\usepackage\s*(?:\[[^\]]*\])?\s*\{[^}]*\}/g)].at(-1) ?? /\\documentclass\s*(?:\[[^\]]*\])?\s*\{[^}]*\}/.exec(head);
  if (!packages) return null; // a fragment without a preamble is not ours to complete
  const at = packages.index + packages[0].length;
  return { from: at, to: at, insert: `\n\\usepackage${options ? `[${options}]` : ''}{${name}}` };
}

/** Is the class one that already loads its own graphics and mathematics? */
export const documentClass = (text) => /\\documentclass\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/.exec(visible(text))?.[1].trim() ?? null;

export const PAGE_SETTINGS = Object.freeze({
  size: { label: 'Text size', options: [['10pt', '10 pt'], ['11pt', '11 pt'], ['12pt', '12 pt']], normal: '10pt' },
  font: { label: 'Typeface', options: [['', 'Computer Modern'], ['mathptmx', 'Times'], ['mathpazo', 'Palatino'], ['helvet', 'Helvetica']], normal: '' },
  margin: { label: 'Margins', options: [['', 'As the class has them'], ['2cm', 'Narrow, 2 cm'], ['2.5cm', 'Medium, 2.5 cm'], ['3.5cm', 'Wide, 3.5 cm']], normal: '' },
  spacing: { label: 'Line spacing', options: [['', 'Single'], ['1.15', '1.15'], ['1.3', 'One and a half'], ['1.6', 'Double']], normal: '' },
  numbers: { label: 'Numbering', options: [['', 'Page numbers'], ['empty', 'None']], normal: '' },
});

const FONTS = ['mathptmx', 'mathpazo', 'helvet'];
const GEOMETRY = /\\usepackage\s*(?:\[([^\]]*)\])?\s*\{geometry\}/;
const LINE_SPREAD = /\\linespread\s*\{([\d.]+)\}/;
const PAGE_STYLE = /\\pagestyle\s*\{([^}]*)\}/;
const CLASS = /\\documentclass\s*(?:\[([^\]]*)\])?\s*\{([^}]*)\}/;

function preamble(text) {
  const code = visible(text);
  const begin = code.search(/\\begin\s*\{document\}/);
  return begin < 0 ? null : code.slice(0, begin);
}

/** What the text says now. A value that is not in the lists above is returned as it stands. */
export function pageSettings(text) {
  const head = preamble(text);
  if (head === null || !CLASS.test(head)) return null;
  return {
    size: /\b(\d+pt)\b/.exec(CLASS.exec(head)[1] ?? '')?.[1] ?? PAGE_SETTINGS.size.normal,
    font: FONTS.find((name) => new RegExp(`\\\\usepackage\\s*(?:\\[[^\\]]*\\])?\\s*\\{${name}\\}`).test(head)) ?? '',
    margin: /(?:^|,)\s*margin\s*=\s*([^,\s]+)/.exec(GEOMETRY.exec(head)?.[1] ?? '')?.[1] ?? '',
    spacing: LINE_SPREAD.exec(head)?.[1] ?? '',
    numbers: PAGE_STYLE.exec(head)?.[1] === 'empty' ? 'empty' : '',
  };
}

/** The edit that changes one page setting, or null when there is nothing to change. */
export function setPage(text, name, value) {
  const head = preamble(text);
  if (head === null || pageSettings(text)?.[name] === value) return null;
  const replace = (pattern, insert) => {
    const match = pattern.exec(head);
    if (!match) return null;
    // Removing a command that has a line of its own removes the line.
    const to = match.index + match[0].length;
    const alone = !insert && (match.index === 0 || head[match.index - 1] === '\n') && head[to] === '\n';
    return { from: match.index, to: alone ? to + 1 : to, insert };
  };
  const append = (insert) => {
    const last = [...head.matchAll(/\\usepackage\s*(?:\[[^\]]*\])?\s*\{[^}]*\}/g)].at(-1) ?? CLASS.exec(head);
    const at = last.index + last[0].length;
    return { from: at, to: at, insert: `\n${insert}` };
  };
  if (name === 'size') {
    const [, options = '', kind] = CLASS.exec(head);
    const list = options.split(',').map((each) => each.trim()).filter((each) => each && !/^\d+pt$/.test(each));
    return replace(CLASS, `\\documentclass[${[value, ...list].join(',')}]{${kind}}`);
  }
  if (name === 'font') {
    const command = value && (value === 'helvet' ? '\\renewcommand{\\familydefault}{\\sfdefault}\\usepackage[scaled]{helvet}' : `\\usepackage{${value}}`);
    return replace(new RegExp(`(?:\\\\renewcommand\\{\\\\familydefault\\}\\{\\\\sfdefault\\}\\s*)?\\\\usepackage\\s*(?:\\[[^\\]]*\\])?\\s*\\{(?:${FONTS.join('|')})\\}`), command) ?? append(command);
  }
  if (name === 'margin') {
    const now = GEOMETRY.exec(head);
    if (!now) return append(`\\usepackage[margin=${value}]{geometry}`);
    const rest = (now[1] ?? '').split(',').map((each) => each.trim()).filter((each) => each && !/^margin\s*=/.test(each));
    const options = [...(value ? [`margin=${value}`] : []), ...rest];
    return replace(GEOMETRY, options.length ? `\\usepackage[${options.join(',')}]{geometry}` : '');
  }
  if (name === 'spacing') return replace(LINE_SPREAD, value && `\\linespread{${value}}`) ?? append(`\\linespread{${value}}`);
  if (name === 'numbers') return replace(PAGE_STYLE, value && `\\pagestyle{${value}}`) ?? append(`\\pagestyle{${value}}`);
  throw new Error(`Unknown setting ${name}`);
}

// ---- Graphs ------------------------------------------------------------------------------------------------------------

const WIDTH = String.raw`([\d.]*)\s*\\(?:text|line|column)width`;
const INCLUDE = /\\includegraphics\s*(?:\[([^\]]*)\])?\s*\{([^}]*)\}/g;
/** A graph that TeX draws from a file of commands, stretched to a width. */
const DRAWN = new RegExp(String.raw`\\resizebox\s*\{\s*(?:${WIDTH})?[^}]*\}\s*\{!\}\s*\{\s*\\input\s*\{([^}]*)\}\s*\}`, 'g');
const number = (match) => (match ? Number(match[1] || 1) : NaN);

/** Every picture that the text includes, with where its options stand. */
export function included(text) {
  const code = visible(text);
  return [
    ...[...code.matchAll(INCLUDE)].map((match) => ({ name: match[2].trim().replace(/\.(pdf|png)$/, ''), drawn: false, options: match[1] ?? '', width: number(new RegExp(`(?:^|,)\\s*width\\s*=\\s*${WIDTH}`).exec(match[1] ?? '')), match })),
    ...[...code.matchAll(DRAWN)].map((match) => ({ name: match[2].trim().replace(/\.tex$/, ''), drawn: true, options: '', width: match[1] === undefined ? NaN : Number(match[1] || 1), match })),
  ].map(({ match, ...rest }) => ({ ...rest, from: match.index, to: match.index + match[0].length })).sort((a, b) => a.from - b.from);
}

const picture = (name, share, { drawn, options = [] }) => (drawn ? `\\resizebox{${share}\\textwidth}{!}{\\input{${name}}}` : `\\includegraphics[${[`width=${share}\\textwidth`, ...options].join(',')}]{${name}}`);

/** The block that shows a graph. @param {{drawn?: boolean, share?: number}} [how] `drawn` is for a file of commands rather than a picture */
export const figureBlock = (name, caption = 'Caption', { drawn = false, share = 0.7 } = {}) =>
  `\\begin{figure}[!ht]\n  \\centering\n  ${picture(name, share, { drawn })}\n  \\caption{${caption}}\n  \\label{fig:${name}}\n\\end{figure}`;

/** Edits that give every use of a graph a width, as a share of the text. */
export function setWidth(text, name, share) {
  return included(text).filter((each) => each.name === name).map(({ from, to, options, drawn }) => ({
    from, to, insert: picture(name, share, { drawn, options: options.split(',').map((each) => each.trim()).filter((each) => each && !/^width\s*=/.test(each)) }),
  }));
}
