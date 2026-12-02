import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import tailwindcss from '@tailwindcss/vite';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import remarkCallout from './src/plugins/remark-callout.mjs';
import remarkBaseUrl from './src/plugins/remark-base-url.mjs';

const SITE_BASE = '/MyFirstWeb';

export default defineConfig({
  site: 'https://luzi-zh.github.io',
  base: SITE_BASE,
  integrations: [mdx()],
  vite: {
    plugins: [tailwindcss()],
  },
  markdown: {
    remarkPlugins: [remarkMath, remarkCallout, [remarkBaseUrl, SITE_BASE]],
    rehypePlugins: [rehypeKatex],
    shikiConfig: {
      themes: {
        light: 'github-light',
        dark: 'tokyo-night',
      },
      wrap: false,
    },
  },
});
