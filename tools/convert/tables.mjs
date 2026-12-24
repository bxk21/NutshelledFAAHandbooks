// Turns the cells word-page.mjs found into Markdown tables. Markdown has no
// merged cells, so a cell that covers several rows is repeated in each of them,
// and a heading over several columns goes in front of each column's own. A cell
// that covers rows and columns at once, a note in a corner, is written once.

const blank = (cell) => !cell.text;

/** Lays `rows` of cells ({ col, span, up, text, bold }) out as a full grid of { text, bold, wide }. */
export function fullGrid(rows, cols) {
  const grid = [];
  for (const row of rows) {
    const line = Array.from({ length: cols }, () => ({ text: '', bold: false }));
    for (const c of row) {
      const cell = !c.up ? c : c.span > 1 ? { text: '', bold: false } : grid.at(-1)?.[c.col] ?? c;
      for (let i = c.col; i < c.col + c.span; i++) line[i] = { text: cell.text, bold: cell.bold, wide: c.span === cols, from: c.col };
    }
    grid.push(line);
  }
  // Double borders leave columns and rows no text can be in.
  const used = Array.from({ length: cols }, (_, i) => grid.some((r) => !r[i].wide && !blank(r[i]) && (r[i].from === i || !blank(r[r[i].from]))));
  const own = (i) => grid.some((r) => !r[i].wide && r[i].from === i && !blank(r[i]));
  const keep = used.map((u, i) => u && (own(i) || i === 0));
  return grid.filter((r) => !r.every(blank)).map((r) => r.filter((_, i) => keep[i]));
}

/** How many rows at the top are headings: all in bold, or the first row when nothing is. */
function headingRows(grid) {
  let n = 0;
  // A word alone at the start of a row names the group of rows under it.
  const group = (row) => row[0].wide || row.slice(1).every(blank);
  while (n < grid.length - 1 && !group(grid[n]) && grid[n].every((c) => c.bold || blank(c))) n++;
  return n;
}

const same = (a, b) => a.length === b.length && a.every((c, i) => c.text === b[i].text);

/** One grid from a table and what follows of it on the next page, without the repeated heading. */
export function joinGrids(first, next) {
  let n = 0;
  while (n < next.length && n < first.length && same(first[n], next[n])) n++;
  return [...first, ...next.slice(n)];
}

export function tableMarkdown(grid) {
  // A bold line right across the top names the table; one further down names a group of rows.
  const titles = [];
  while (grid.length > 1 && grid[0][0].wide) titles.push(grid.shift()[0].text);
  // One across the bottom is a note on it.
  const notes = [];
  while (grid.length > 2 && grid.at(-1)[0].wide) notes.unshift(grid.pop()[0].text);
  const plain = (t) => t.replaceAll('**', '');
  const n = headingRows(grid);
  const cols = grid[0].length;
  const heads = Array.from({ length: cols }, (_, i) => [...new Set(grid.slice(0, n).map((r) => plain(r[i].text)).filter(Boolean))].join(': '));
  // A heading over several columns is said once, and so is a cell over the columns that share it.
  const shared = (i) => i > 0 && heads[i] === heads[i - 1];
  const head = heads.map((h, i) => (shared(i) ? '' : h));
  const cell = (t) => t.replace(/\|/g, '\\|') || ' ';
  const line = (cells) => `| ${cells.map(cell).join(' | ')} |`;
  const body = grid.slice(n).map((r) => line(r.map((c, i) => ((c.wide && i > 0) || (shared(i) && c.from !== undefined && c.from === r[i - 1].from) ? '' : c.text))));
  return [...titles.map((t) => `${t}\n`), line(head), `|${' --- |'.repeat(cols)}`, ...body].join('\n') + notes.map((t) => `\n\n${t}`).join('');
}

/**
 * Whether `line` of a cell between `x0` and `x1` was ended on purpose: the first word of
 * the `next` one had room to spare on it. Word only breaks a line where the next word does
 * not fit. In type of one width that is exact, and a line after a dash is likely an item of a
 * list; elsewhere widths are estimated, so the room must be plain.
 */
export function endsEarly(line, next, x0, x1) {
  const MARGIN = 5.4; // on either side of a cell
  if (line.runs.every((r) => r.size < 9)) return false; // the number of a note
  const spare = next.runs[0].font?.startsWith('Courier') || /^- ?/.test(next.runs[0].str) ? 0 : 24;
  let word = 0;
  for (const r of next.runs) {
    const [first] = r.str.trimStart().match(/^[^\s-]*-?/);
    word += (r.w * first.length) / (r.str.trimStart().length || 1);
    if (first.length < r.str.trimStart().length) break;
  }
  const space = line.runs.at(-1).size * 0.6;
  // Along the line, and by its length, which is what counts when it is centered.
  return Math.min(x1 - MARGIN - line.x1, x1 - x0 - 2 * MARGIN - (line.x1 - line.x0)) - space - word > spare;
}
