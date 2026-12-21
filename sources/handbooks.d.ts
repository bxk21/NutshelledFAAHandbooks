export interface HandbookPart {
  slug: string;
  kind: 'chapter' | 'glossary';
  chapter?: number;
  title: string;
  pdf: string;
  sha256: string;
  retrieved: string;
}

export interface Handbook {
  title: string;
  shortTitle: string;
  edition: string;
  page: string;
  fullPdf: string;
  profile: string;
  parts: HandbookPart[];
}
