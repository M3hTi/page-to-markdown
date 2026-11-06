import { beforeAll, describe, expect, it } from 'vitest';
import { isBuiltInNoise } from '@/content/safety';
import type { CaptureMode, ExtractionResult } from '@/types';

// The picker's "already removed automatically" and extraction's built-in noise
// pass must be one rule. Extraction keeps callout asides (<aside class="warning">)
// for the converter, so the picker must not call them removed, and a rule the
// user picks for one must actually remove it.

type Extract = (mode?: CaptureMode, siteSelectors?: string[]) => ExtractionResult;
let extract: Extract;
beforeAll(async () => {
  await import('@/content/extract');
  extract = (window as unknown as { __pageToMarkdownExtract: Extract }).__pageToMarkdownExtract;
});

const FILLER = Array(30)
  .fill('<p>Variables are named storage for data, and this sentence pads the article body.</p>')
  .join('');

const PAGE = `<main><article><h1>Variables</h1>${FILLER}
    <aside class="warning" id="callout"><p id="callout-text">CALLOUT Reserved words must not be used.</p></aside>
    <aside class="warning cookie-banner" id="callout-noise"><p>NOISY callout.</p></aside>
    ${FILLER}</article>
  <aside class="sidebar" id="plain"><p id="plain-text">SIDEBAR Popular posts this week.</p></aside>
  <nav><aside class="note" id="callout-in-nav"><p>NAV callout.</p></aside></nav></main>`;

const $ = (s: string) => document.querySelector(s)!;

describe('isBuiltInNoise: the one rule for what the built-in pass removes', () => {
  it('keeps a callout aside and its content', () => {
    document.body.innerHTML = PAGE;
    expect(isBuiltInNoise($('#callout'))).toBe(false);
    expect(isBuiltInNoise($('#callout-text'))).toBe(false);
  });

  it('still removes a plain sidebar aside and its content', () => {
    document.body.innerHTML = PAGE;
    expect(isBuiltInNoise($('#plain'))).toBe(true);
    expect(isBuiltInNoise($('#plain-text'))).toBe(true);
  });

  it('a callout is still removed when another built-in rule matches it or an ancestor', () => {
    document.body.innerHTML = PAGE;
    expect(isBuiltInNoise($('#callout-noise'))).toBe(true); // class~="cookie-banner"
    expect(isBuiltInNoise($('#callout-in-nav'))).toBe(true); // inside <nav>
  });
});

describe('extraction agrees with isBuiltInNoise', () => {
  it('keeps the callout and drops the sidebar with no site rules', () => {
    document.title = 'Variables';
    document.body.innerHTML = PAGE;
    const result = extract('whole-page', []);
    if (!result.ok) throw new Error('expected content');
    expect(result.html).toContain('CALLOUT Reserved words');
    expect(result.html).not.toContain('SIDEBAR');
    expect(result.html).not.toContain('NOISY');
  });

  it('a rule picked for a callout aside really removes it (it used to match nothing)', () => {
    document.title = 'Variables';
    document.body.innerHTML = PAGE;
    const result = extract('whole-page', ['aside.warning']);
    if (!result.ok) throw new Error('expected content');
    expect(result.skippedSiteSelectors).toEqual([]);
    expect(result.html).not.toContain('CALLOUT Reserved words');
  });
});
