/**
 * Text with the characters Markdown reads as markup escaped. A web address stays
 * as it is, with the bracket that closes after it: a backslash would become part
 * of the link.
 */
export function escapeMd(text) {
  return text.replace(/((?:https?:\/\/|www\.)[^\s<>[\]]*\]?)|([\\`*_[\]<>])/g, (all, address) => address ?? `\\${all}`);
}
