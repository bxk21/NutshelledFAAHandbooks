import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';
import { unified } from '@astrojs/markdown-remark';
import rehypeFaaLinks from './src/lib/rehype-faa-links.mjs';

export default defineConfig({
  integrations: [preact()],
  // /phak/glossary.html served as /phak/glossary: Nutshell fetches the link's
  // URL as written, and a trailing-slash redirect would cost a round trip.
  build: { format: 'file' },
  trailingSlash: 'never',
  markdown: {
    // unified rather than Astro 7's default Sätteri processor: the link plugin
    // is a plain rehype transform that its tests run without Astro.
    processor: unified({ rehypePlugins: [rehypeFaaLinks], smartypants: false }),
  },
});
