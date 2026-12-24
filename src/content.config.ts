import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const handbooks = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/handbooks' }),
  schema: z.object({
    title: z.string(),
    handbook: z.string(),
    chapter: z.number().optional(),
    appendix: z.string().optional(),
    kind: z.enum(['chapter', 'appendix', 'glossary', 'acronyms']),
    edition: z.string(),
    source: z.url(),
    pages: z.string().optional(),
  }),
});

export const collections = { handbooks };
