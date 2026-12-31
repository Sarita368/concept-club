import { defineConfig } from 'vite';

export default defineConfig({
  // three.js loads after the page is usable, so its size doesn't delay the first view.
  build: { chunkSizeWarningLimit: 700 },
  plugins: [
    {
      // Link previews need a full address. Netlify gives the site's own address as URL.
      name: 'site-url',
      transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', process.env.URL ?? ''),
    },
  ],
});
