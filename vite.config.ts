import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    {
      // Link previews need a full address. Netlify gives the site's own address as URL.
      name: 'site-url',
      transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', process.env.URL ?? ''),
    },
  ],
});
