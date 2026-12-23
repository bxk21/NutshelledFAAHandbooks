// Words the PDF broke over two lines, where the break is still in the text as "cross- check".

/** "com- pressor" in a drawing's narrow column: one word, if the text uses it whole or a half of it is no word. */
export function joinWords(text, vocabulary) {
  const known = (w) => vocabulary.has(w.toLowerCase());
  return text.replace(/([A-Za-z]{2,})- ([a-z]{2,})/g, (all, a, b) => (known(a + b) || (!known(a) && !known(b)) ? a + b : all));
}

/** "cross- check" in running text keeps its hyphen; "high- and low-wing" is meant as it is. Figures are left alone. */
export function joinHyphens(markdown) {
  return markdown.split(/(<figure[\s\S]*?<\/figure>)/).map((s) => (s.startsWith('<figure') ? s
    : s.replace(/([A-Za-z]{2,})- (?!(?:and|or|to|nor|but|through|versus|than)\b)([a-z]{2,})/g, '$1-$2'))).join('');
}
