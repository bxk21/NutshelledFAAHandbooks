// How each handbook's typography maps to document structure. Fonts are read
// from the PDFs (tools/convert/dump-layout.mjs prints them); a new handbook
// gets a profile only if its typesetting differs from these.

const key = (r) => `${r.font}@${Math.round(r.size * 2) / 2}`;

export const PROFILES = {
  // PHAK and the other FAA-H-8083 handbooks: two columns, Times body,
  // Helvetica headings, captions "Figure N-N." in Helvetica Bold 8.
  'faa-2col': {
    classify(r) {
      if (r.font.startsWith('AgencyFB')) return { type: 'skip' }; // chapter opener title
      if (r.font === 'Helvetica' && r.size === 10 && r.y < 50) return { type: 'pageLabel' };
      const k = key(r);
      const level = { 'Helvetica-Bold@12': 2, 'Helvetica-Bold@10': 3, 'Times-BoldItalic@11': 4 }[k];
      if (level) return { type: 'heading', level };
      if (r.font === 'Helvetica-Bold' && r.size === 8 && /^Figure\s+\d+-\d+\.?$/.test(r.str.trim())) return { type: 'captionLabel' };
      if (k === 'Times-Italic@9') return { type: 'captionText' };
      if (r.font.startsWith('Times-') && r.size >= 5 && r.size <= 10.5) {
        const style = { 'Times-Roman': '', 'Times-Italic': 'em', 'Times-Bold': 'strong', 'Times-BoldItalic': 'strongem' }[r.font];
        if (style !== undefined) return { type: 'body', style };
      }
      return { type: 'figure' };
    },
  },
};
