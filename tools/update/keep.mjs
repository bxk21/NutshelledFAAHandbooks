// Deciding which of the parts that converted cleanly can go on the site together.

/**
 * The parts that pass together. `passes(parts)` puts exactly those parts on the
 * site and checks it. When all of them fail, halves are tried, so one bad part
 * among many costs few checks and never holds the others back.
 */
export async function keepPassing(parts, passes) {
  const add = async (kept, more) => {
    if (!more.length || await passes([...kept, ...more])) return [...kept, ...more];
    if (more.length === 1) return kept;
    const half = Math.ceil(more.length / 2);
    return add(await add(kept, more.slice(0, half)), more.slice(half));
  };
  return add([], parts);
}

/** handbooks.json with `parts` ([{ id, part, edition }]) in it, each in place of the entry with its slug. */
export function withParts(handbooks, parts) {
  const books = structuredClone(handbooks);
  for (const { id, part, edition } of parts) {
    const book = books[id];
    book.parts = [...book.parts.filter((p) => p.slug !== part.slug), part]
      .sort((a, b) => (a.chapter ?? 99) - (b.chapter ?? 99) || (a.section ?? 0) - (b.section ?? 0));
    if (edition) book.edition = edition;
  }
  return books;
}

/** Which parts --accept records: those named ("ifh", "ifh/10-ifr-flight"), or every one converted since its page last changed. */
export function toAccept(parts, names) {
  const named = (p) => names.includes(p.id) || names.includes(`${p.id}/${p.slug}`);
  const unknown = names.filter((n) => !parts.some((p) => p.id === n || `${p.id}/${p.slug}` === n));
  if (unknown.length) throw new Error(`no such part: ${unknown.join(', ')}`);
  const missing = names.length ? parts.filter((p) => named(p) && !p.measured) : [];
  if (missing.length) throw new Error(`convert first: ${missing.map((p) => `${p.id}/${p.slug}`).join(', ')}`);
  return parts.filter((p) => (names.length ? named(p) : p.measured && p.measured >= p.written));
}

/** The line of a failed test run or build that says what is wrong, not npm's line that something is. */
export function firstProblem(output) {
  const lines = output.split('\n').map((l) => l.trim()).filter(Boolean);
  const list = lines.findIndex((l) => /^check-headings: \d+ problem/.test(l));
  return lines[list + 1 || -1] ?? lines.find((l) => /^✖ (?!failing tests)|^not ok/.test(l)) ?? lines.find((l) => /error/i.test(l) && !/^npm err/i.test(l)) ?? lines.at(-1);
}
