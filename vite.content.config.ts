import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Content build passes: each bundles one script the popup injects on demand
// with chrome.scripting.executeScript({ files }) as a single self-contained
// IIFE file. MV3 injected files cannot use ES module imports, hence IIFE, and
// Rollup's IIFE output can't code-split, hence one pass per script:
//   (default)     src/content/extract.ts -> content/extract.js (+ Readability)
//   --mode picker src/content/picker.ts  -> content/picker.js  (element picker)
export default defineConfig(({ mode }) => {
  const entry = mode === 'picker' ? 'picker' : 'extract';
  return {
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src'),
      },
    },
    build: {
      emptyOutDir: false,
      outDir: 'dist',
      rollupOptions: {
        input: resolve(__dirname, `src/content/${entry}.ts`),
        output: {
          format: 'iife',
          entryFileNames: `content/${entry}.js`,
        },
      },
    },
  };
});
