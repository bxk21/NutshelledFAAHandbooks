// How each handbook's typography maps to document structure. Fonts are read
// from the PDFs (tools/convert/dump-layout.mjs prints them); a new handbook
// gets a profile only if its typesetting differs from these.

// Symbols the FAA set in other fonts inside running text. Dropping one changes
// a formula ("100 lb x 150 in" lost its sign), so each is mapped to the
// character it prints as.
const SYMBOL_FONTS = /^(MSReferenceSansSerif|MicrosoftSansSerif|Symbol(MT)?|Wingdings3?)$/;
const SYMBOLS = { 'Wingdings3:r': '∆', 'MSReferenceSansSerif:x': '×', 'MicrosoftSansSerif:x': '×' };

const key = (r) => `${r.font}@${Math.round(r.size * 2) / 2}`;

export const PROFILES = {
  // PHAK and the other FAA-H-8083 handbooks: two columns, Times body,
  // Helvetica headings, captions "Figure N-N." in Helvetica Bold 8.
  'faa-2col': {
    resizedText: /(?<![A-Za-z])(?:V|C|L\/D)$/, // anywhere else in this layout, a change of size is not a subscript
    classify(r) {
      if (r.font.startsWith('AgencyFB')) return { type: 'skip' }; // chapter opener title
      if (/^(Helvetica|Arial(MT)?)$/.test(r.font) && r.size === 10 && r.y < 55) return { type: 'pageLabel' };
      const k = key(r);
      // Exact sizes: labels inside drawings are often a scaled 11.8 or 10.2.
      const level = { 'Helvetica-Bold@12': 2, 'Helvetica-Bold@10': 3, 'Arial-BoldMT@10': 3, 'Times-BoldItalic@11': 4 }[`${r.font}@${r.size}`];
      if (level) return { type: 'heading', level };
      if (r.font === 'Helvetica-Bold' && r.size === 8 && /^Figure\s+(\d+|[A-Z])-\d+\.?$/.test(r.str.trim())) return { type: 'captionLabel' };
      if (k === 'Times-Italic@9') return { type: 'captionText' };
      // Myriad captions are a hidden layer from an older edition, with that
      // edition's numbers (chapter 4 holds a "Figure 2-8."), so they stay out.
      // The Instrument Flying Handbook has the same in Arial.
      if (r.font.startsWith('Myriad-') || r.font === 'Arial-ItalicMT' || (r.font === 'Arial-BoldMT' && /^Figure \d+-\d+\.$/.test(r.str.trim()))) return { type: 'figure', hidden: true };
      if (SYMBOL_FONTS.test(r.font) && r.size >= 7 && r.size <= 10.5) {
        const text = SYMBOLS[`${r.font}:${r.str.trim()}`];
        return { type: 'body', style: '', symbol: true, ...(text && { text }) };
      }
      if (/^TimesNewRoman/.test(r.font) && r.size >= 9 && r.size <= 10.5) {
        const italic = /Italic/.test(r.font);
        const bold = /Bold/.test(r.font);
        return { type: 'body', style: bold && italic ? 'strongem' : bold ? 'strong' : italic ? 'em' : '' };
      }
      if (r.font.startsWith('Times-') && r.size >= 5 && r.size <= 10.5) {
        const style = { 'Times-Roman': '', 'Times-Italic': 'em', 'Times-Bold': 'strong', 'Times-BoldItalic': 'strongem' }[r.font];
        if (style !== undefined) return { type: 'body', style };
      }
      return { type: 'figure' };
    },
  },

  // Aviation Weather Handbook (FAA-H-8083-28B): made in Word, one column,
  // numbered headings. word-page.mjs says what each piece of text is.
  'faa-word': {
    margin: 72,
    resizedText: true,
    paragraphGap: 15, // lines are 12.6 apart, paragraphs 18.7
    word: true,
    classify: () => ({ type: 'figure' }),
  },

  // Airplane Flying Handbook (FAA-H-8083-3C): made in Word, one column. The
  // same face goes by several names, sometimes within one line.
  'faa-1col': {
    margin: 36, // where the column starts
    resizedText: true,
    paragraphGap: 13.5, // lines are 11.3 apart, paragraphs at least 15
    classify(r) {
      const bold = /Bold/.test(r.font);
      const italic = /Italic/.test(r.font);
      if (r.font === 'Arial-ItalicMT' && r.size < 2) return { type: 'figure', hidden: true };
      if (r.font.startsWith('Calibri') && r.y < 55) return { type: 'pageLabel' };
      if (/^(Arial|Helvetica)/.test(r.font) && bold) {
        if (r.size >= 14) return { type: 'skip' }; // handbook and chapter title
        if (r.size <= 9 && /^Figure\s+\d+-\d+/.test(r.str.trim())) return { type: 'captionLabel' };
        const level = { 12: 2, 11: 3, 10: 3 }[r.size];
        if (level) return { type: 'heading', level };
      }
      if (/^(Segoe ?UI|Symbol|AgencyFB|Arial$)/.test(r.font) && r.size >= 8 && r.size <= 10 && r.str.trim().length < 3) return { type: 'body', style: '', ...(r.str.trim() === '⦁' && { text: '•' }) };
      if (/^Times/.test(r.font) && r.size >= 6 && r.size <= 10) {
        return { type: 'body', style: bold && italic ? 'strongem' : bold ? 'strong' : italic ? 'em' : '' };
      }
      return { type: 'figure' };
    },
  },
};
