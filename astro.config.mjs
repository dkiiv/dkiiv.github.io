import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { satteri } from '@astrojs/markdown-satteri';
import { prosePlugin } from './src/plugins/prose.mjs';

function includeInSitemap(page) {
  let pathname = page;
  try {
    pathname = new URL(page).pathname;
  } catch {
    pathname = page;
  }
  if (pathname.includes('404')) return false;
  if (pathname === '/og.png' || pathname.startsWith('/og/')) return false;
  if (pathname.endsWith('.xml')) return false;
  return true;
}

export default defineConfig({
  site: 'https://dkiiv.github.io',
  trailingSlash: 'always',
  integrations: [mdx(), sitemap({ filter: includeInSitemap })],
  markdown: {
    shikiConfig: {
      theme: 'github-dark-dimmed',
      wrap: false,
      langAlias: {
        conf: 'ini',
        cfg: 'ini',
      },
    },
    processor: satteri({
      hastPlugins: [prosePlugin],
    }),
  },
});
