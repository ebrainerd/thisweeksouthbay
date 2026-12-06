// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://www.thisweeksouthbay.com',
  output: 'static',
  trailingSlash: 'never',
  redirects: {
    '/event/joy-around-the-world-tree-lighting-2026-12-03':
      '/event/joy-around-the-world-festival-holidays-2026-12-10',
    '/event/winter-wonderland-mom-said-yes-2026-12-06': '/',
  },
  integrations: [
    sitemap({
      filter: (page) => !page.includes('/flyer') && !page.includes('/404'),
    }),
  ],
});
