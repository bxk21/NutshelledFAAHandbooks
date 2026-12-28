import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const handbooks = defineCollection({
  // The handbooks' glossaries are read by src/lib/references.mjs, which makes the shared one of them.
  loader: glob({ pattern: ['**/*.md', '!**/{glossary,acronyms}.md'], base: './src/content/handbooks' }),
  schema: z.object({
    title: z.string(),
    handbook: z.string(),
    chapter: z.number().optional(),
    appendix: z.string().optional(),
    kind: z.enum(['chapter', 'appendix']),
    edition: z.string(),
    source: z.url(),
    pages: z.string().optional(),
  }),
});

/** The glossary and the acronyms, written by scripts/build-lists.mjs. */
const shared = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/shared' }),
  schema: z.object({ title: z.string() }),
});

export const collections = { handbooks, shared };
