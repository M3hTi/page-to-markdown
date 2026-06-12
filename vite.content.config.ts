import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Second build pass: bundles src/content/extract.ts (which pulls in
// @mozilla/readability) as a single self-contained IIFE file that the popup
// injects on demand with chrome.scripting.executeScript({ files }).
// MV3 injected files cannot use ES module imports, hence the IIFE format.
export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  build: {
    emptyOutDir: false,
    outDir: 'dist',
    rollupOptions: {
      input: resolve(__dirname, 'src/content/extract.ts'),
      output: {
        format: 'iife',
        entryFileNames: 'content/extract.js',
      },
    },
  },
});
