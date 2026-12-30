import { defineConfig } from 'vite';

// three.js loads after the page is usable, so its size doesn't delay the first view.
export default defineConfig({ build: { chunkSizeWarningLimit: 700 } });
