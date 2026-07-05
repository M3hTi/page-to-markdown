import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/types';

// Settings defaults are contract: stored settings merge over these, so a
// changed default silently changes behavior for every existing user.

describe('DEFAULT_SETTINGS (#21)', () => {
  it('defaults autoGenerate to on', () => {
    expect(DEFAULT_SETTINGS.autoGenerate).toBe(true);
  });

  it('REGRESSION GUARD: pins the exact defaults object — the five v1 toggles unchanged', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      includeMetadata: true,
      includeToc: true,
      preserveImages: true,
      preserveLinks: true,
      detectCodeLanguage: true,
      autoGenerate: true,
    });
  });
});
