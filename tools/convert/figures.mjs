// Where a figure goes among the paragraphs around it.

/** Whether `figure` is all there is under its heading: moved up to where it is mentioned, it would leave the heading empty. */
export function aloneUnderHeading(blocks, figure) {
  const at = blocks.indexOf(figure);
  const text = (b) => b.type !== 'figure';
  const [before, after] = [blocks.slice(0, at).findLast(text), blocks.slice(at).find(text)];
  return before?.type === 'heading' && (!after || (after.type === 'heading' && after.level <= before.level));
}
