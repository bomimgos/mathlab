/** Reads what TeX says about a run and puts it in plain words. */

const HINTS = [
  [/Undefined control sequence/, (more) => `Unknown command ${/(\\[a-zA-Z@]+|\\.)\s*$/.exec(more)?.[1] ?? ''}`.trim(), 'It is misspelled, or its package is not loaded.'],
  [/Missing \$ inserted/, () => 'Mathematics outside of $…$', 'Signs such as ^ and _ work only inside $…$ or a formula block.'],
  [/Environment (\S+) undefined/, (more, [, name]) => `Unknown environment ${name}`, 'It is misspelled, or its package is not loaded.'],
  [/\\begin\{(.+?)\} (?:on input line \d+ )?ended by \\end\{(.+?)\}/, (more, [, a, b]) => `\\begin{${a}} is closed by \\end{${b}}`, 'Every \\begin needs an \\end with the same name.'],
  [/File `(.+?)' not found/, (more, [, name]) => (/\.(sty|cls)$/.test(name) ? `The package ${name.replace(/\.\w+$/, '')} is not part of this app` : `The file ${name} does not exist`), ''],
  [/Runaway argument|Paragraph ended before (\S+) was complete/, () => 'A closing } is missing', 'The argument that started before this line never ends.'],
  [/Extra alignment tab/, () => 'Too many & in a row', 'The row has more cells than the table or matrix has columns.'],
  [/Misplaced alignment tab/, () => 'An & outside of a table', 'Write \\& for the sign itself.'],
  [/Extra \}, or forgotten (.+)/, () => 'A } too many, or a missing opening one', ''],
  [/Missing \} inserted|Missing \{ inserted/, () => 'A brace is missing', ''],
  [/Double superscript/, () => 'Two powers on one symbol', 'Group them: {a^b}^c.'],
  [/Double subscript/, () => 'Two indices on one symbol', 'Group them: a_{b_c}.'],
  [/Emergency stop|no legal \\end found/, () => 'The text ends too early', 'Check for a missing \\end{document}.'],
  [/There's no line here to end/, () => 'A \\\\ where there is no line to end', ''],
  [/Missing number/, () => 'A number is missing', ''],
  [/Illegal unit of measure/, () => 'A length without a unit', 'Write 2cm or 12pt, not only 2.'],
  [/Can be used only in preamble/, () => 'This belongs before \\begin{document}', ''],
  [/Unicode character (.+?) \(/, (more, [, sign]) => `The sign ${sign} is not known to LaTeX`, 'Use a command for it, or remove it.'],
  [/Lonely \\item|Something's wrong--perhaps a missing \\item/, () => 'A list without \\item', 'Text in a list has to follow an \\item.'],
];

/** @returns {{line: number | null, message: string, hint: string, severity: 'error' | 'warning'}[]} lines count from 1 */
export function readLog(log) {
  const found = [];
  const lines = joinLines(log);
  for (let i = 0; i < lines.length; i++) {
    const match = /^(?:\.\/)?main\.tex:(\d+): (.*)$/.exec(lines[i]) ?? /^(?!l\.)()! (.*)$/.exec(lines[i]);
    if (!match) continue;
    const more = lines.slice(i + 1, i + 12).find((line) => /^l\.\d+/.test(line)) ?? '';
    const said = match[2].replace(/^(?:LaTeX|Package|Class)(?: \w+)? Error: /, '');
    if (/^ ?==> Fatal error|Fatal error occurred/.test(said)) continue;
    let entry = { message: said.replace(/\.$/, ''), hint: '' };
    for (const [pattern, words, hint] of HINTS) {
      const hit = pattern.exec(match[2]);
      if (hit) { entry = { message: words(more, hit), hint }; break; }
    }
    // TeX goes on after an error and often stumbles over the same place again.
    const line = Number(match[1]) || Number(/^l\.(\d+)/.exec(more)?.[1]) || null;
    if (!found.some((each) => each.line === line && each.message === entry.message)) found.push({ line, ...entry, severity: 'error' });
  }
  for (const line of lines) {
    const missing = /LaTeX Warning: (Reference|Citation) `(.+?)' .*undefined on input line (\d+)/.exec(line);
    if (missing && !found.some((each) => each.line === Number(missing[3]) && each.message.includes(missing[2]))) found.push({ line: Number(missing[3]), message: `No ${missing[1] === 'Reference' ? '\\label' : 'source'} is called ${missing[2]}`, hint: '', severity: 'warning' });
  }
  return found;
}

/** TeX breaks its messages after 79 characters. */
function joinLines(log) {
  const lines = [];
  let open = false;
  for (const line of log.split('\n')) {
    if (open) lines[lines.length - 1] += line; else lines.push(line);
    open = line.length === 79;
  }
  return lines;
}
