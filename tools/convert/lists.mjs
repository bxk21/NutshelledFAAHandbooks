// Appendices set lists in two columns without drawing a table: an abbreviation
// and its meaning, or a phrase and, after a row of dots, its shorthand.

export const LIST_MARKER = /^(•|\d+\.|[a-z][.)])$/;
/** The dots that lead across a line in a hand-set list: "Bank ....... 20°". */
export const LEADER = /\s*(?:\.\s?){5,}\s*/;

const cell = (segments, bold = false) => ({ segments, bold });
const dotted = (line) => Boolean(line) && LEADER.test(line.segments.map((s) => s.text).join(''));

/**
 * What the line `l` adds to such a table: { cells, x } for a new row, `x` being
 * where its second column starts; { more } for text that goes on in the last
 * row's second cell; null when the line is not part of a list.
 * `next` is the line after it. `table` is the list the line would go on with,
 * if one is open: { x }. `word`: whether the book was made in Word.
 */
export function listRow(l, next, table, word) {
  if (!word) {
    if (dotted(l)) {
      const dots = l.segments.findIndex((s) => LEADER.test(s.text));
      if (dots < 0) return null; // dots in two typefaces
      const [before, after] = l.segments[dots].text.split(LEADER);
      return { cells: [cell([...l.segments.slice(0, dots), { text: before, style: '' }]), cell([{ text: after ?? '', style: '' }, ...l.segments.slice(dots + 1)])] };
    }
    // The headings over the two columns, and a line that names the rows under it.
    if (!dotted(next)) return null;
    if (l.role.type === 'heading' && l.tabular) return { cells: [cell(l.segments.slice(0, 1), true), cell(l.segments.slice(1), true)] };
    return table && l.role.type === 'body' ? { cells: [cell(l.segments), cell([])] } : null;
  }
  if (l.role.type !== 'body' || LIST_MARKER.test(l.runs[0].str.trim())) return null;
  const second = l.runs.findIndex((r, i) => i && (table ? Math.abs(r.x - table.x) < 3 : r.x - l.runs[i - 1].x - l.runs[i - 1].w > 24));
  if (second > 0) return { cells: [cell(l.segments.slice(0, second)), cell(l.segments.slice(second))], x: l.runs[second].x };
  return table && Math.abs(l.x0 - table.x) <= 3 ? { more: l.segments } : null; // a meaning that takes two lines
}
