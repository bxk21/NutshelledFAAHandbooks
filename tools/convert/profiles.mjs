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
    classify(r) {
      if (r.font.startsWith('AgencyFB')) return { type: 'skip' }; // chapter opener title
      if (/^(Helvetica|Arial(MT)?)$/.test(r.font) && r.size === 10 && r.y < 55) return { type: 'pageLabel' };
      const k = key(r);
      // Exact sizes: labels inside drawings are often a scaled 11.8 or 10.2.
      const level = { 'Helvetica-Bold@12': 2, 'Helvetica-Bold@10': 3, 'Arial-BoldMT@10': 3, 'Times-BoldItalic@11': 4 }[`${r.font}@${r.size}`];
      if (level) return { type: 'heading', level };
      if (r.font === 'Helvetica-Bold' && r.size === 8 && /^Figure\s+\d+-\d+\.?$/.test(r.str.trim())) return { type: 'captionLabel' };
      if (k === 'Times-Italic@9') return { type: 'captionText' };
      // Myriad captions are a hidden layer from an older edition, with that
      // edition's numbers (chapter 4 holds a "Figure 2-8."), so they stay out.
      if (r.font.startsWith('Myriad-')) return { type: 'figure', hidden: true };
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
};
