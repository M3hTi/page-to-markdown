import { describe, expect, it } from 'vitest';
import { Readability } from '@mozilla/readability';
import { convertToMarkdown } from '@/markdown/converter';
import { DEFAULT_SETTINGS, type ExtractionResult, type ExtractionSuccess } from '@/types';

// End-to-end: Readability (configured as in content/extract.ts) must keep
// the class hints the popup-side converter relies on for callouts and
// code-language detection. Readability strips classes unless keepClasses
// is set — this test guards that wiring.

const filler = Array(40)
  .fill('<p>JavaScript variables are named storage for data, and this sentence pads the article body so Readability accepts it as real content.</p>')
  .join('\n');

const PAGE = `<!doctype html><html><head><title>Variables</title></head><body>
  <article>
    <h1>Variables</h1>
    ${filler}
    <div class="important important_warn">
      <div class="important__header">Reserved names</div>
      <div class="important__content"><p>There is a list of reserved words.</p></div>
    </div>
    <pre><code class="language-js">let message = 'Hello';</code></pre>
    ${filler}
  </article>
</body></html>`;

function extractLikeContentScript(html: string): ExtractionSuccess {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const article = new Readability(doc, { keepClasses: true }).parse();
  if (!article?.content) throw new Error('Readability found no content');
  return {
    ok: true,
    title: article.title ?? 'Variables',
    byline: article.byline ?? null,
    url: 'https://javascript.info/variables',
    html: article.content,
    textLength: article.textContent?.trim().length ?? 0,
  };
}

describe('extraction → conversion pipeline', () => {
  it('keeps callout and code-language class hints through Readability', () => {
    const md = convertToMarkdown(extractLikeContentScript(PAGE), {
      ...DEFAULT_SETTINGS,
      includeMetadata: false,
      includeToc: false,
    });
    expect(md).toContain('> [!WARNING]');
    expect(md).toContain('> There is a list of reserved words.');
    expect(md).toContain("```javascript\nlet message = 'Hello';\n```");
  });
});

// Regression for issue #1: the REAL extractPage() entry point — including the
// NOISE_SELECTORS pre-clean that the test above deliberately skips — must not
// destroy an <aside> callout. Drives window.__pageToMarkdownExtract, the same
// function the popup injects and calls.
async function extractViaRealPipeline(bodyHtml: string, title = 'Variables'): Promise<ExtractionResult> {
  document.title = title;
  document.body.innerHTML = bodyHtml;
  await import('@/content/extract'); // registers window.__pageToMarkdownExtract
  const fn = (window as unknown as { __pageToMarkdownExtract?: () => ExtractionResult })
    .__pageToMarkdownExtract;
  if (!fn) throw new Error('extractor was not registered on window');
  return fn();
}

describe('real extraction pipeline (with pre-clean)', () => {
  it('keeps an <aside> callout as a [!WARNING] alert end to end', async () => {
    const body = `<article>
      <h1>Variables</h1>
      ${filler}
      <aside class="warning"><p>Reserved words must not be used as variable names.</p></aside>
      ${filler}
    </article>`;

    const result = await extractViaRealPipeline(body);
    expect(result.ok).toBe(true);

    const md = convertToMarkdown(result as ExtractionSuccess, {
      ...DEFAULT_SETTINGS,
      includeMetadata: false,
      includeToc: false,
    });
    expect(md).toContain('> [!WARNING]');
    expect(md).toContain('Reserved words must not be used as variable names.');
  });

  // Regression for #2 (coupled to #1): the aside->section rewrite gates on
  // calloutKind(), so an over-eager match would now KEEP an ordinary aside and
  // render it as a false callout. An incidental-keyword class that survives
  // Readability ("alert-dismissible" — unlike "related-info", which Readability
  // strips via its own unlikelyCandidates) must not become a [!NOTE].
  it('does not promote an incidental-keyword aside to a callout', async () => {
    const body = `<article>
      <h1>Variables</h1>
      ${filler}
      <aside class="alert-dismissible"><p>This dismissible banner text is long enough to read like content.</p></aside>
      ${filler}
    </article>`;

    const result = await extractViaRealPipeline(body);
    expect(result.ok).toBe(true);

    const md = convertToMarkdown(result as ExtractionSuccess, {
      ...DEFAULT_SETTINGS,
      includeMetadata: false,
      includeToc: false,
    });
    expect(md).not.toContain('> [!NOTE]');
  });

  // Regression for #3: NOISE_SELECTORS matched [class*="..."] substrings, which
  // deleted innocent content whose class merely contains a stem (cooking blog's
  // "cookie-recipe", an article's "advertising-history"). The control proves
  // Readability would otherwise keep them. Exact-token matching must spare the
  // innocent collisions while still stripping genuine consent/ad noise.
  it('keeps innocent noise-substring classes while still stripping genuine noise', async () => {
    const body = `<article>
      <h1>Baking</h1>
      ${filler}
      <div class="cookie-recipe"><p>SURVIVE-1 Cream the butter and sugar until light and fluffy, then fold in the flour.</p></div>
      <section class="advertising-history"><p>SURVIVE-2 Television advertising changed dramatically during the 1960s as colour spread.</p></section>
      <div class="newsletter-archive"><p>SURVIVE-3 Our newsletter archive spans two decades of essays on typography.</p></div>
      <div class="chocolate-chip-cookie"><p>SURVIVE-4 Store the chocolate chip cookies in an airtight jar for freshness.</p></div>
      <div class="cookie-consent"><p>STRIP-1 We use cookies to improve your experience. Accept all?</p></div>
      <div class="cookie-banner"><p>STRIP-2 This site uses cookies for analytics tracking.</p></div>
      <div class="cookie-settings"><p>STRIP-3 Manage your cookie settings and vendors here.</p></div>
      <div class="cookie-preferences"><p>STRIP-4 Update your cookie preferences at any time.</p></div>
      <div class="adsbygoogle"><p>STRIP-5 Sponsored advertisement block content.</p></div>
      <div class="cookie-consent-banner"><p>STRIP-6 Longer single-token consent banner compound.</p></div>
      ${filler}
    </article>`;

    const result = await extractViaRealPipeline(body);
    expect(result.ok).toBe(true);

    const md = convertToMarkdown(result as ExtractionSuccess, {
      ...DEFAULT_SETTINGS,
      includeMetadata: false,
      includeToc: false,
    });
    // Innocent collisions survive:
    expect(md).toContain('SURVIVE-1'); // cookie-recipe
    expect(md).toContain('SURVIVE-2'); // advertising-history
    expect(md).toContain('SURVIVE-3'); // newsletter-archive
    expect(md).toContain('SURVIVE-4'); // chocolate-chip-cookie
    // Genuine noise is still stripped:
    expect(md).not.toContain('STRIP-1'); // cookie-consent
    expect(md).not.toContain('STRIP-2'); // cookie-banner
    expect(md).not.toContain('STRIP-3'); // cookie-settings
    expect(md).not.toContain('STRIP-4'); // cookie-preferences
    expect(md).not.toContain('STRIP-5'); // adsbygoogle
    expect(md).not.toContain('STRIP-6'); // cookie-consent-banner (longer compound)
  });
});

// --- Selection extraction seam (#10) ---
// Drives the REAL injected extractor in 'selection' mode: set up a document,
// build a real Range, install it as the window selection, then call the
// extractor exactly as the popup (#12) will.
async function extractSelection(
  bodyHtml: string,
  makeRange: () => Range,
  title = 'Selection Page',
): Promise<ExtractionResult> {
  document.title = title;
  document.body.innerHTML = bodyHtml;
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(makeRange());
  await import('@/content/extract');
  const fn = (
    window as unknown as {
      __pageToMarkdownExtract?: (mode?: 'whole-page' | 'selection') => ExtractionResult;
    }
  ).__pageToMarkdownExtract;
  if (!fn) throw new Error('extractor was not registered on window');
  return fn('selection');
}

/** A range that selects a whole element by id. */
function rangeAround(id: string): Range {
  const r = document.createRange();
  r.selectNode(document.getElementById(id)!);
  return r;
}

describe('selection extraction seam — Phase A: serialization (#10)', () => {
  it('serializes only the selected nodes, excluding unselected siblings', async () => {
    const result = await extractSelection(
      '<article><p id="keep">KEEP THIS sentence.</p><p id="skip">DROP THIS sibling.</p></article>',
      () => rangeAround('keep'),
    );
    expect(result.ok).toBe(true);
    const payload = result as ExtractionSuccess;
    expect(payload.html).toContain('KEEP THIS sentence.');
    expect(payload.html).toContain('<p');
    expect(payload.html).not.toContain('DROP THIS sibling.');
  });

  it('sets title from document.title, url from location.href, byline null', async () => {
    const result = await extractSelection(
      '<article><p id="keep">Some selected text.</p></article>',
      () => rangeAround('keep'),
      'My Selection Title',
    );
    expect(result.ok).toBe(true);
    const payload = result as ExtractionSuccess;
    expect(payload.title).toBe('My Selection Title');
    expect(payload.url).toBe(location.href);
    expect(payload.byline).toBeNull();
  });

  it('sets textLength from the selected text', async () => {
    const result = await extractSelection(
      '<article><p id="keep">Exactly these words.</p></article>',
      () => rangeAround('keep'),
    );
    expect(result.ok).toBe(true);
    expect((result as ExtractionSuccess).textLength).toBe('Exactly these words.'.length);
  });

  it('returns no-content when there is no selection', async () => {
    document.title = 'Nothing';
    document.body.innerHTML = '<article><p>Unselected.</p></article>';
    window.getSelection()?.removeAllRanges();
    await import('@/content/extract');
    const fn = (
      window as unknown as {
        __pageToMarkdownExtract?: (mode?: 'whole-page' | 'selection') => ExtractionResult;
      }
    ).__pageToMarkdownExtract!;
    expect(fn('selection').ok).toBe(false);
  });
});

const SELECTION_SETTINGS = { ...DEFAULT_SETTINGS, includeMetadata: false, includeToc: false };

/** Real selection path → converter, the way #12 will assemble it (selection
 * payload, prependTitleHeading: false). */
async function selectionToMarkdown(bodyHtml: string, makeRange: () => Range): Promise<string> {
  const result = await extractSelection(bodyHtml, makeRange);
  if (!result.ok) throw new Error('selection extraction returned no-content');
  return convertToMarkdown(result, SELECTION_SETTINGS, new Date(), { prependTitleHeading: false });
}

/** A range spanning two elements (used to produce orphaned fragments). */
function rangeBetween(startId: string, endId: string): Range {
  const r = document.createRange();
  r.setStartBefore(document.getElementById(startId)!);
  r.setEndAfter(document.getElementById(endId)!);
  return r;
}

describe('selection extraction seam — Phase B: conversion interaction (#10)', () => {
  it('#1 raw-aside lock: a selected <aside class="warning"> converts to [!WARNING]', async () => {
    const md = await selectionToMarkdown(
      '<article><aside id="a" class="warning"><p>Heads up, read this carefully.</p></aside></article>',
      () => rangeAround('a'),
    );
    expect(md).toContain('> [!WARNING]');
    expect(md).toContain('Heads up, read this carefully.');
  });

  it('#2 inheritance: a selected <div class="related-info"> does NOT become a false [!NOTE]', async () => {
    const md = await selectionToMarkdown(
      '<article><div id="r" class="related-info"><p>See our other articles.</p></div></article>',
      () => rangeAround('r'),
    );
    expect(md).not.toContain('> [!NOTE]');
    expect(md).toContain('See our other articles.');
  });

  it('mid-structure floor: orphaned list items convert without crashing, non-empty', async () => {
    const md = await selectionToMarkdown(
      '<ul><li id="l1">one</li><li id="l2">two</li></ul>',
      () => rangeBetween('l1', 'l2'),
    );
    expect(md.trim()).not.toBe('');
    expect(md).toContain('one');
    expect(md).toContain('two');
  });

  it('mid-structure floor: orphaned table cells convert without crashing, non-empty', async () => {
    const md = await selectionToMarkdown(
      '<table><tbody><tr><td id="c1">cellA</td><td id="c2">cellB</td></tr></tbody></table>',
      () => rangeBetween('c1', 'c2'),
    );
    expect(md.trim()).not.toBe('');
    expect(md).toContain('cellA');
    expect(md).toContain('cellB');
  });

  it('image-only: a selected <img alt="A cat"> → ![A cat](src), non-empty', async () => {
    const md = await selectionToMarkdown(
      '<article><img id="img" alt="A cat" src="https://img.test/cat.png"></article>',
      () => rangeAround('img'),
    );
    expect(md.trim()).not.toBe('');
    expect(md).toContain('![A cat](https://img.test/cat.png)');
  });

  it('image-only with empty alt: a selected <img alt=""> → ![](src), non-empty, kept', async () => {
    const md = await selectionToMarkdown(
      '<article><img id="img" alt="" src="https://img.test/cat.png"></article>',
      () => rangeAround('img'),
    );
    expect(md.trim()).not.toBe('');
    expect(md).toContain('![](https://img.test/cat.png)');
  });

  it('whitespace-only selection → empty produced Markdown (gate keys on this, not textLength)', async () => {
    const md = await selectionToMarkdown(
      '<article><p id="ws">   </p></article>',
      () => {
        const r = document.createRange();
        r.selectNodeContents(document.getElementById('ws')!);
        return r;
      },
    );
    expect(md.trim()).toBe('');
  });
});

describe('per-site extraction overrides (P2-1)', () => {
  it('removes elements matching a site-specific selector alongside the built-in noise selectors', async () => {
    document.title = 'Variables';
    document.body.innerHTML = `<article>
      <h1>Variables</h1>
      ${filler}
      <div class="custom-promo">STRIP-ME this should be removed by the site override.</div>
      ${filler}
    </article>`;
    await import('@/content/extract');
    const fn = (
      window as unknown as {
        __pageToMarkdownExtract?: (
          mode?: 'whole-page' | 'selection',
          siteSelectors?: string[],
        ) => ExtractionResult;
      }
    ).__pageToMarkdownExtract!;
    const result = fn('whole-page', ['.custom-promo']);
    expect(result.ok).toBe(true);
    const md = convertToMarkdown(result as ExtractionSuccess, {
      ...DEFAULT_SETTINGS,
      includeMetadata: false,
      includeToc: false,
    });
    expect(md).not.toContain('STRIP-ME');
  });

  it('REGRESSION GUARD: no siteSelectors argument produces byte-identical output to before', async () => {
    document.title = 'Variables';
    document.body.innerHTML = `<article><h1>Variables</h1>${filler}</article>`;
    await import('@/content/extract');
    const fn = (
      window as unknown as {
        __pageToMarkdownExtract?: (
          mode?: 'whole-page' | 'selection',
          siteSelectors?: string[],
        ) => ExtractionResult;
      }
    ).__pageToMarkdownExtract!;
    // extractPage clones the document before Readability touches it, so
    // calling fn() twice against the same untouched document.body is safe.
    expect(fn('whole-page', [])).toEqual(fn());
  });
});
