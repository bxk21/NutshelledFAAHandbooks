import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';
import { rehypeHeadingIds, unified } from '@astrojs/markdown-remark';
import rehypeFaaLinks from './src/lib/rehype-faa-links.mjs';
import rehypeSectionLinks from './src/lib/rehype-section-links.mjs';

export default defineConfig({
  integrations: [preact()],
  // /phak/glossary.html served as /phak/glossary: Nutshell fetches the link's
  // URL as written, and a trailing-slash redirect would cost a round trip.
  build: { format: 'file' },
  trailingSlash: 'never',
  markdown: {
    // unified rather than Astro 7's default Sätteri processor: the link plugins
    // are plain rehype transforms that their tests run without Astro.
    processor: unified({ rehypePlugins: [rehypeFaaLinks, rehypeHeadingIds, rehypeSectionLinks], smartypants: false }),
  },
});
