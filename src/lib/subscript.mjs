// Subscripts where only plain text can be kept: a search index, a list of
// headings, the browser's storage. "V<sub>X</sub>" is written V_X there.

const SUB = /<sub>(.*?)<\/sub>/g;

/** Markdown or HTML without its markup and escapes. */
export const plainText = (text) => text.replace(/<[^>]+>/g, '').replace(/\*+/g, '').replace(/\\(.)/g, '$1').trim();

/** The same, with each subscript kept as V_X. */
export const marked = (text) => plainText(text.replace(SUB, '_$1'));

/**
 * "Derivation of V_MC" as [['Derivation of V', false], ['MC', true]]: each piece of text, and whether it is a subscript.
 * @param {string} text
 * @returns {[string, boolean][]}
 */
export function pieces(text) {
  return text.split(/_([A-Za-z0-9-]+)/).map((value, i) => /** @type {[string, boolean]} */ ([value, i % 2 === 1])).filter(([value]) => value);
}

/**
 * HTML with the plain symbols in it given back their subscripts: `symbols` is
 * ['V_X'], and "VX" becomes V<sub>X</sub> wherever it stands alone.
 */
export function withSubscripts(html, symbols) {
  if (!symbols?.length) return html;
  const byPlain = new Map(symbols.map((s) => [s.replace('_', ''), s.replace(/_(.+)/, '<sub>$1</sub>')]));
  const names = [...byPlain.keys()].sort((a, b) => b.length - a.length).map((s) => s.replace(/[/-]/g, '\\$&'));
  return html.replace(new RegExp(`(?<![\\w&])(?:${names.join('|')})(?!\\w)`, 'g'), (plain) => byPlain.get(plain));
}

const SYMBOL = /((?:L\/)?[A-Za-z0-9]*[A-Za-z])<sub>([A-Za-z0-9-]+)<\/sub>(?![A-Za-z0-9])/g;

/** The symbols a stretch of HTML only ever writes with a subscript, as ['V_X']. */
export function symbolsIn(html) {
  const text = html.replace(/<(?!\/?sub>)[^>]+>/g, '');
  const found = new Set([...text.matchAll(SYMBOL)].map((m) => `${m[1]}_${m[2]}`));
  const rest = text.replace(SYMBOL, ' ');
  // "VMC" is a speed in one sentence and the weather in the next: the reader of plain text cannot tell which.
  return [...found].filter((s) => !new RegExp(`(?<![A-Za-z0-9])${s.replace('_', '')}(?![A-Za-z0-9])`).test(rest));
}
