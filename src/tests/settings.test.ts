import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/types';
import { DEFAULT_FRONTMATTER_TEMPLATE } from '@/markdown/metadata';

// Settings defaults are contract: stored settings merge over these, so a
// changed default silently changes behavior for every existing user.

describe('DEFAULT_SETTINGS (#21)', () => {
  it('defaults the Obsidian preset to off (P3-2)', () => {
    expect(DEFAULT_SETTINGS.obsidianPreset).toBe(false);
  });

  it('defaults the frontmatter template to the pre-P2-3 block (P2-3)', () => {
    expect(DEFAULT_SETTINGS.frontmatterTemplate).toBe(DEFAULT_FRONTMATTER_TEMPLATE);
  });

  it('defaults autoGenerate to on', () => {
    expect(DEFAULT_SETTINGS.autoGenerate).toBe(true);
  });

  it('defaults downloadImages to OFF — it is the one network carve-out (P2-2)', () => {
    expect(DEFAULT_SETTINGS.downloadImages).toBe(false);
  });

  it('REGRESSION GUARD: pins the exact defaults object — the five v1 toggles unchanged', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      includeMetadata: true,
      includeToc: true,
      preserveImages: true,
      preserveLinks: true,
      detectCodeLanguage: true,
      autoGenerate: true,
      downloadImages: false,
      frontmatterTemplate: DEFAULT_FRONTMATTER_TEMPLATE,
      obsidianPreset: false,
      rtlWrapper: true,
    });
  });
});
