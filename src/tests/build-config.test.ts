// @vitest-environment node
// (importing a Vite config pulls in esbuild, whose TextEncoder invariant check
// breaks under jsdom; same reason as manifest.test.ts)
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import contentConfig from '../../vite.content.config';

// Picker build step 7 (spec §9): Rollup's IIFE format can't code-split, so the
// picker gets its own pass of the content config, selected by --mode.

type Pass = {
  build: {
    emptyOutDir: boolean;
    outDir: string;
    rollupOptions: { input: string; output: { format: string; entryFileNames: string } };
  };
};

const pass = (mode: string): Pass =>
  (typeof contentConfig === 'function'
    ? contentConfig({ mode, command: 'build' })
    : contentConfig) as unknown as Pass;
const posix = (p: string) => p.replace(/\\/g, '/');

describe('content build passes (picker step 7)', () => {
  it('the default pass still builds content/extract.js exactly as before', () => {
    const { build } = pass('production');
    expect(posix(build.rollupOptions.input)).toMatch(/\/src\/content\/extract\.ts$/);
    expect(build.rollupOptions.output).toEqual({ format: 'iife', entryFileNames: 'content/extract.js' });
    expect(build.emptyOutDir).toBe(false); // must not wipe the main build's output
    expect(build.outDir).toBe('dist');
  });

  it('--mode picker builds content/picker.js from src/content/picker.ts as a self-contained IIFE', () => {
    const { build } = pass('picker');
    expect(posix(build.rollupOptions.input)).toMatch(/\/src\/content\/picker\.ts$/);
    expect(build.rollupOptions.output).toEqual({ format: 'iife', entryFileNames: 'content/picker.js' });
    expect(build.emptyOutDir).toBe(false);
    expect(build.outDir).toBe('dist');
  });

  it('npm run build runs the picker pass after the extract pass', () => {
    const pkg = JSON.parse(readFileSync(resolve(__dirname, '../../package.json'), 'utf-8'));
    expect(pkg.scripts.build).toBe(
      'tsc --noEmit && vite build && vite build --config vite.content.config.ts && vite build --config vite.content.config.ts --mode picker',
    );
  });
});
