import { describe, expect, it } from 'vitest';

// Picker build step 4: NOISE_SELECTORS lives in its own module so the picker
// can say "already removed automatically" without importing extract.ts,
// whose import registers the extractor on window as a side effect.

describe('content/noise.ts (picker step 4)', () => {
  it('exports NOISE_SELECTORS without registering the extractor', async () => {
    delete (window as { __pageToMarkdownExtract?: unknown }).__pageToMarkdownExtract;
    const { NOISE_SELECTORS } = await import('@/content/noise');
    expect(NOISE_SELECTORS.length).toBeGreaterThan(0);
    expect('__pageToMarkdownExtract' in window).toBe(false);
  });

  it('keeps the chrome selectors first, then exact-token class AND id pairs only', async () => {
    const { NOISE_SELECTORS } = await import('@/content/noise');
    expect(NOISE_SELECTORS.slice(0, 5)).toEqual([
      'nav',
      'footer',
      'aside',
      '[role="banner"]',
      '[aria-modal="true"]',
    ]);
    const tokenSelectors = NOISE_SELECTORS.slice(5);
    expect(tokenSelectors.length % 2).toBe(0);
    for (let i = 0; i < tokenSelectors.length; i += 2) {
      const token = /^\[class~="([^"]+)"\]$/.exec(tokenSelectors[i])?.[1];
      expect(token, tokenSelectors[i]).toBeTruthy();
      expect(tokenSelectors[i + 1]).toBe(`[id~="${token}"]`);
    }
    // Regression #3: never a substring match, and never a bare stem.
    expect(NOISE_SELECTORS.some((s) => s.includes('*='))).toBe(false);
    for (const stem of ['cookie', 'ad', 'advert', 'newsletter']) {
      expect(NOISE_SELECTORS).not.toContain(`[class~="${stem}"]`);
    }
    expect(NOISE_SELECTORS).toContain('[class~="cookie-consent"]');
    expect(NOISE_SELECTORS).toContain('[id~="onetrust-banner-sdk"]');
  });

  it('every selector is valid', async () => {
    const { NOISE_SELECTORS } = await import('@/content/noise');
    for (const selector of NOISE_SELECTORS) {
      expect(() => document.querySelectorAll(selector), selector).not.toThrow();
    }
  });
});
