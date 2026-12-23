// Where the right column of a two-column page starts.

/** How many runs start at each whole x. */
const rounded = (runs) => {
  const counts = new Map();
  for (const r of runs) counts.set(Math.round(r.x), (counts.get(Math.round(r.x)) ?? 0) + 1);
  return counts;
};

/** The x of the right column's margin, or undefined when nothing shows it. `runs` carry their role. */
export function rightColumn(runs, pageWidth) {
  const printed = (r) => r.str.trim();
  const body = runs.filter((r) => r.role.type === 'body' && r.size >= 9);
  const lines = body.filter(printed);
  const starts = [...rounded(body)].filter(([, n]) => n >= 3).map(([x]) => x).sort((a, b) => a - b);
  // The last column of a table in the left half also starts a few lines at one
  // place, but there lines of the left column run across it.
  const crossed = (x) => lines.filter((r) => r.x < x - 6 && r.x + r.w > x + 2).length;
  const right = starts.find((x) => x - starts[0] > pageWidth / 3 && crossed(x) < 3);
  if (right === undefined) return undefined;
  // In a right column that is nearly all lists, few lines start at its true
  // margin: the markers, a heading, the sentence that opens a list.
  const startsLine = (r) => !lines.some((o) => o !== r && Math.abs(o.y - r.y) < 3 && o.x < r.x && r.x - o.x - o.w < 8);
  const outdented = runs.filter((r) => ['body', 'heading'].includes(r.role.type) && printed(r) && r.x < right && r.x > right - 30 && crossed(r.x) < 3 && startsLine(r));
  return Math.min(right, ...outdented.map((r) => r.x));
}
