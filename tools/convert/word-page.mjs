// Reads the parts of a page made in Word that font sizes alone do not tell
// apart: numbered headings, captions set like the text, footnotes, and tables,
// whose cells are found from the lines drawn around them.

const mid = (a, b) => (a + b) / 2;
const isThin = (b) => b.kind === 'path' && Math.min(b.x1 - b.x0, b.y1 - b.y0) < 2;
const touch = (a, b, pad) => a.x0 <= b.x1 + pad && a.x1 >= b.x0 - pad && a.y0 <= b.y1 + pad && a.y1 >= b.y0 - pad;
const inside = (r, b) => r.x + Math.min(r.w, 6) / 2 > b.x0 && r.x < b.x1 && r.y + r.size / 3 > b.y0 && r.y + r.size / 3 < b.y1;

/** Groups boxes that touch, as [{ x0, y0, x1, y1, members }]. */
function clusters(boxes, pad) {
  const groups = [];
  for (const b of boxes) {
    const hits = groups.filter((g) => touch(g, b, pad) && g.members.some((m) => touch(m, b, pad)));
    const g = { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, members: [b] };
    for (const h of hits) {
      Object.assign(g, { x0: Math.min(g.x0, h.x0), y0: Math.min(g.y0, h.y0), x1: Math.max(g.x1, h.x1), y1: Math.max(g.y1, h.y1) });
      g.members.push(...h.members);
      groups.splice(groups.indexOf(h), 1);
    }
    groups.push(g);
  }
  return groups;
}

/** Positions of parallel lines, a double line counted once. */
function positions(values) {
  const out = [];
  for (const v of values.sort((a, b) => a - b)) {
    const last = out.at(-1);
    if (last && v - last.to < 4) last.to = v;
    else out.push({ from: v, to: v });
  }
  return out.map((p) => mid(p.from, p.to));
}

/**
 * The ruled tables on a page: [{ x0, y0, x1, y1, xs, ys, rows }]. A row is a list of
 * cells { col, span, down, up, runs }: how many columns and rows it covers, and
 * `up` when it only carries on a cell of the row above. A frame around one
 * picture or one paragraph has a single cell and is no table.
 */
export function findTables(runs, boxes) {
  const images = boxes.filter((b) => b.kind === 'image');
  const tables = [];
  for (const g of clusters(boxes.filter(isThin), 1.5)) {
    if (g.x1 - g.x0 < 60 || g.y1 - g.y0 < 12) continue;
    const across = g.members.filter((b) => b.x1 - b.x0 >= b.y1 - b.y0 && b.x1 - b.x0 > 5);
    const down = g.members.filter((b) => b.y1 - b.y0 > b.x1 - b.x0 && b.y1 - b.y0 > 5);
    const xs = positions(down.map((b) => mid(b.x0, b.x1)));
    const ys = positions(across.map((b) => mid(b.y0, b.y1))).reverse(); // from the top
    const [cols, rows] = [xs.length - 1, ys.length - 1];
    if (cols < 1 || rows < 1 || cols * rows < 2) continue;
    if (images.some((i) => touch(i, g, -2) && (i.x1 - i.x0) * (i.y1 - i.y0) > (g.x1 - g.x0) * (g.y1 - g.y0) * 0.6)) continue;
    const wall = (x, row) => down.some((b) => Math.abs(mid(b.x0, b.x1) - x) < 4 && b.y0 <= mid(ys[row], ys[row + 1]) && b.y1 >= mid(ys[row], ys[row + 1]));
    const floor = (y, col) => across.some((b) => Math.abs(mid(b.y0, b.y1) - y) < 4 && b.x0 <= mid(xs[col], xs[col + 1]) && b.x1 >= mid(xs[col], xs[col + 1]));
    const grid = Array.from({ length: rows }, (_, row) => {
      const cells = [];
      for (let col = 0; col < cols; col++) {
        const open = cells.at(-1);
        if (open && !wall(xs[col], row)) open.span++;
        else cells.push({ col, span: 1, down: 1, up: row > 0 && !floor(ys[row], col), runs: [] });
      }
      return cells;
    });
    const box = { x0: g.x0, y0: g.y0, x1: g.x1, y1: g.y1 };
    const at = (r) => {
      const y = r.y + r.size / 3;
      const x = r.x + Math.min(r.w, 6) / 2;
      const row = ys.findIndex((v, i) => i < rows && y <= v + 2 && y > ys[i + 1] - 0.01);
      const col = xs.findIndex((v, i) => i < cols && x >= v - 2 && x < xs[i + 1]);
      let to = grid[row]?.find((c) => col >= c.col && col < c.col + c.span);
      for (let i = row; to?.up && i > 0; ) {
        i--;
        const above = grid[i].find((c) => c.col === to.col);
        if (!above) break;
        to = above;
      }
      return to;
    };
    for (const r of runs) if (inside(r, box)) at(r)?.runs.push(r);
    tables.push({ ...box, xs, ys, rows: grid });
  }
  return tables.sort((a, b) => b.y1 - a.y1);
}

/** Splits "Figure 5-5. Heat Transfer" and "2. See text" into the label and the text. */
function splitLabel(run) {
  const [, label] = run.str.match(/^((?:Figure|Table) [A-Z\d]+-\d+\.|\d{1,2}\.(?= [A-Z]))/) ?? [];
  if (!label) return [run];
  if (/^\d/.test(label) && !(run.size === 10 && run.x < 110)) return [run];
  const w = (run.w * label.length) / run.str.length;
  return [{ ...run, w, str: label }, ...(run.str.length > label.length ? [{ ...run, x: run.x + w, w: run.w - w, str: run.str.slice(label.length).trimStart() }] : [])];
}

const STYLES = { 'TimesNewRomanPS-BoldMT': 'strong', 'TimesNewRomanPS-ItalicMT': 'em', 'TimesNewRomanPS-BoldItalicMT': 'strongem', 'CourierNewPSMT': 'code', 'CourierNewPS-BoldMT': 'codestrong', 'CourierNewPS-ItalicMT': 'code' };
const isText = (r) => /^(TimesNewRoman|CourierNew|Symbol|CambriaMath)/.test(r.font);
const SMALL = 9; // superscripts, and the smallest print in tables

/**
 * Gives every run its role, and takes the tables and footnotes out of the page.
 * @returns {{ runs: object[], boxes: object[], tables: object[], notes: { number: string, runs: object[] }[] }}
 */
export function readWordPage({ runs: printed, boxes: drawn }) {
  // Behind the text of a cover page: a photograph, and a pale panel over it.
  const cover = drawn.some((b) => b.kind === 'image' && b.x1 - b.x0 > 600 && b.y1 - b.y0 > 600);
  const boxes = cover ? [] : drawn;
  // Raised and lowered figures stand close enough to their line to be put on it.
  for (const r of printed.filter((r) => r.size < SMALL)) {
    const line = printed.find((o) => o.size > SMALL && Math.abs(o.y - r.y) < 6 && Math.abs(o.x + o.w - r.x) < 3);
    if (line && Math.abs(r.y - line.y) > 0.5) r.y = line.y + 2 * Math.sign(r.y - line.y);
  }
  // A table the FAA numbers as a figure stays one: "Figure 13-5. Stability Types".
  const isFigure = (t) => printed.some((r) => /^Figure [A-Z\d]+-\d+\./.test(r.str) && r.y < t.y0 && t.y0 - r.y < 30);
  const all = findTables(printed, boxes);
  const tables = all.filter((t) => !isFigure(t));
  const charts = all.filter(isFigure);
  const inTable = new Set(tables.flatMap((t) => t.rows.flat().flatMap((c) => c.runs)));
  const style = (r) => ({ type: 'body', style: STYLES[r.font] ?? '' });
  for (const r of inTable) r.role = style(r);
  // The line above the footnotes is two inches long and starts at the margin.
  const rule = boxes.filter((b) => isThin(b) && Math.abs(b.x1 - b.x0 - 144) < 2 && Math.abs(b.x0 - 72) < 2 && !tables.some((t) => touch(t, b, 0))).sort((a, b) => a.y0 - b.y0)[0];
  const images = boxes.filter((b) => b.kind === 'image');

  const notes = [];
  const kept = [];
  for (const r of printed.filter((r) => !inTable.has(r)).flatMap(splitLabel)) {
    if (r.y < 50) r.role = /^[A-Z\d]+-\d+$/.test(r.str.trim()) ? { type: 'pageLabel' } : { type: 'skip' };
    else if (r.size >= 28) r.role = { type: 'skip' }; // the title of a chapter or part
    else if (rule && r.y < rule.y0) { notes.push(r); continue; } // below
    else if (!isText(r) || [...images, ...charts].some((b) => inside(r, b))) r.role = { type: 'figure' };
    else r.role = style(r);
    // What Word prints for a cross-reference whose target is gone, on one line or two.
    if (/^Error! Reference source/.test(r.str) || (r.str.trim() === 'found.' && r.font.includes('Bold') && kept.some((o) => o.str.startsWith('Error! Reference source not') && !/found/.test(o.str) && o.y > r.y && o.y - r.y < 14))) r.role = { type: 'skip' };
    // Word's second-level bullet is the letter o in Courier.
    if (r.str.trim() === 'o' && r.font.startsWith('Courier') && r.x > 100) r.str = '•';
    kept.push(r);
  }

  const text = kept.filter((r) => r.role.type === 'body');
  // "7.3.2" in large type opens a heading; it may run on to a second line.
  for (const n of text.filter((r) => r.size >= 12 && r.x < 75 && /^([A-Z]|\d+)(\.\d+)+$/.test(r.str.trim()))) {
    const role = { type: 'heading', level: Math.min(6, n.str.trim().split('.').length) };
    let y = n.y;
    for (;;) {
      const line = text.filter((r) => r.role.type === 'body' && r.size >= 12 && !r.font.startsWith('Courier') && (Math.abs(r.y - y) < 2 || (y - r.y > 10 && y - r.y < 18 && r.x > 90 && r.x < 160 && !text.some((o) => o.x < 75 && Math.abs(o.y - r.y) < 2))));
      if (!line.length) break;
      for (const r of line) r.role = role;
      y = Math.min(...line.map((r) => r.y));
    }
  }
  // A caption is set like the text, only smaller, and may take several lines.
  for (const label of text.filter((r) => /^(Figure|Table) [A-Z\d]+-\d+\.$/.test(r.str) && r.size === 10)) {
    const figure = label.str.startsWith('Figure');
    label.role = figure ? { type: 'captionLabel' } : { type: 'body', style: 'strong', opens: true };
    if (!figure) label.str += ' ';
    let y = label.y;
    for (;;) {
      const line = text.filter((r) => r !== label && !r.role.done && r.size <= 10 && (Math.abs(r.y - y) < 5 || (y - r.y > 8 && y - r.y < 13)) && !/^(Figure|Table) [A-Z\d]+-\d+\.$/.test(r.str));
      if (!line.length) break;
      for (const r of line) r.role = r.size < SMALL ? (figure ? { type: 'noteMark', of: label.str, done: true } : { ...r.role, done: true }) : figure ? { type: 'captionText', done: true } : { ...r.role, style: 'em', done: true };
      y = Math.min(...line.filter((r) => r.size >= SMALL).map((r) => r.y), y);
      if (!line.some((r) => r.size >= SMALL)) break;
    }
  }
  // Between a picture and its caption: what to look at in it, and whose it is,
  // both in small italics. They go with the caption.
  const spoken = (r) => r.role.type === 'body' && r.size <= 10 && r.str.trim();
  for (const label of kept.filter((r) => r.role.type === 'captionLabel')) {
    const legend = [];
    for (let y = label.y; ;) {
      const above = Math.min(...text.filter((r) => spoken(r) && r.size === 10 && r.y > y + 5).map((r) => r.y));
      if (above - y > (legend.length ? 20 : 26)) break;
      const line = text.filter((r) => spoken(r) && Math.abs(r.y - above) < 5);
      if (!line.every((r) => /em$/.test(r.role.style) || r.size < SMALL)) break;
      legend.unshift(...line.sort((p, q) => p.x - q.x));
      for (const r of line) r.role = r.size < SMALL ? { type: 'noteMark', of: label.str } : { type: 'legend' };
      y = above;
      label.legendTop = above + 10;
    }
    label.legend = legend.filter((r) => r.role.type === 'legend').map((r) => r.str.trim()).join(' ').replace(/ ([.,;:)])/g, '$1');
  }

  return {
    runs: kept,
    boxes: boxes.filter((b) => b !== rule && !tables.some((t) => touch(t, b, -1) && b.x1 - b.x0 <= t.x1 - t.x0 + 4)),
    tables,
    notes: footnotes(notes),
  };
}

/** Footnotes from the runs under the rule: each opens with a small raised number. Words before the first number get a "?", which nothing refers to, so they are reported. */
function footnotes(runs) {
  const out = [];
  for (const r of runs.sort((a, b) => (Math.abs(a.y - b.y) > 5 ? b.y - a.y : a.x - b.x))) {
    if (r.size < SMALL && r.x < 80 && /^\d+$/.test(r.str.trim())) out.push({ number: r.str.trim(), runs: [] });
    else if (r.str.trim() || out.length) {
      if (!out.length) out.push({ number: '?', runs: [] });
      out.at(-1).runs.push({ ...r, role: { type: 'body', style: STYLES[r.font] ?? '' } });
    }
  }
  return out;
}

/** Whether line `l` of code goes on with the report the line `prev` belongs to: just under it, or at the top of the next page. */
export function sameReport(prev, l) {
  if (!prev) return false;
  return prev.page === l.page && prev.col === l.col ? prev.y - l.y < 30 : prev.page === l.page - 1;
}
