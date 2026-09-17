import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { crx } from '@crxjs/vite-plugin';
import { resolve } from 'node:path';
import manifest from './manifest.config';

export default defineConfig({
  plugins: [react(), crx({ manifest })],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  build: {
    // The content extraction script is built by a second pass
    // (vite.content.config.ts) into dist/content/, so don't wipe it.
    emptyOutDir: true,
    rollupOptions: {
      // crxjs only discovers pages the manifest names. The batch page (P3-1)
      // is opened with chrome.tabs.create, so declare it as an entry here.
      input: { batch: resolve(__dirname, 'src/batch/index.html') },
    },
  },
});
