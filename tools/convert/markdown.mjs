/**
 * Text with the characters Markdown reads as markup escaped. A web address stays
 * as it is, with the bracket that closes after it: a backslash would become part
 * of the link.
 */
export function escapeMd(text) {
  return text.replace(/((?:https?:\/\/|www\.)[^\s<>[\]]*\]?)|([\\`*_[\]<>])/g, (all, address) => address ?? `\\${all}`);
}

/** "the Earth ’ s" and "Reflectivity , Base": a change of font leaves a gap that is no space. Code is left alone. */
export function closeUp(markdown) {
  return markdown.split(/(<pre[\s\S]*?<\/pre>|`[^`\n]*`)/).map((s, i) => (i % 2 ? s : s.replace(/(?<=\w) ’ (?=s\b)/g, '’').replace(/(?<=[\w)*]) (?=[,;] )/g, ''))).join('');
}
