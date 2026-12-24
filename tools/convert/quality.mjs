// Decides whether a conversion can be trusted without a person reading it.
// Each conversion yields a few measurements; the accepted ones are committed in
// sources/conversion-baseline.json. A new edition may change the text freely,
// but may not newly lose something: a figure, a caption, a block of text, or
// a symbol the converter has never seen.

/** Problems in `now` that `accepted` (the committed measurements, or undefined for a new part) does not already hold. */
export function regressions(now, accepted) {
  const was = accepted ?? { words: 0, headings: 0, figures: 0, captionsWithoutArt: [], emptyCaptions: [], figureNumberGaps: [], leftoverRuns: 0, leftoverWords: [], lettersLost: 0, unknownFonts: [], garbledFormulas: [], tableRows: [] };
  const problems = [];
  const fresh = (key, label) => {
    const added = (now[key] ?? []).filter((v) => !was[key]?.includes(v));
    if (added.length) problems.push(`${label}: ${added.join(', ')}`);
  };
  fresh('captionsWithoutArt', 'captions with no artwork found');
  fresh('emptyCaptions', 'figures whose caption came out empty');
  fresh('figureNumberGaps', 'figure numbers with no caption');
  fresh('lostNotes', 'footnotes nothing refers to');
  fresh('slivers', 'figures cropped to a sliver');
  fresh('unknownFonts', 'text in fonts the converter does not know');
  fresh('garbledFormulas', 'formulas that need a hand fix');
  fresh('tableRows', 'table rows run into the text');
  fresh('leftoverWords', 'words left out');
  if (now.lettersLost > (was.lettersLost ?? 0)) problems.push(`${now.lettersLost} letters of the running text did not reach the page (accepted: ${was.lettersLost ?? 0})`);
  // A few stray runs (page furniture, hidden layers) are normal; a jump is lost content.
  if (now.leftoverRuns > was.leftoverRuns + 5) problems.push(`${now.leftoverRuns} pieces of text left out (accepted: ${was.leftoverRuns})`);
  // An appendix may be one chart, or a list without a heading; once accepted, that is how it is.
  if (!now.words && accepted?.words !== 0) problems.push('no text converted');
  if (!now.headings && accepted?.headings !== 0) problems.push('no headings found');
  if (accepted) {
    for (const key of ['words', 'headings', 'figures']) {
      if (now[key] < was[key] * 0.8) problems.push(`${key} fell from ${was[key]} to ${now[key]}`);
    }
  }
  return problems;
}
