import { beforeAll, describe, expect, it } from 'vitest';
import type { CaptureMode, ExtractionResult, ExtractionSuccess } from '@/types';

// Picker spec §5a: a site rule keeps running on every later visit, and sites
// change. A class that moves onto the article wrapper would empty the export,
// so extraction skips any site rule whose matches cover > 50% of the page text.

type Extract = (mode?: CaptureMode, siteSelectors?: string[]) => ExtractionResult;
let extract: Extract;

beforeAll(async () => {
  await import('@/content/extract'); // registers window.__pageToMarkdownExtract
  extract = (window as unknown as { __pageToMarkdownExtract: Extract }).__pageToMarkdownExtract;
});

const filler = Array(30)
  .fill('<p>Closures let a function keep using the variables of the scope it was created in, long after that scope has returned.</p>')
  .join('\n');

const PAGE = `
  <div class="layout">
    <article class="post-body">
      <h1>Closures</h1>
      ${filler}
      <div class="promo"><p>PROMO Subscribe to our premium plan for more JavaScript tips every week.</p></div>
      ${filler}
    </article>
    <div class="related"><p>RELATED Five more articles you might like about JavaScript scope.</p></div>
  </div>`;

function run(selectors: string[], body = PAGE): ExtractionSuccess {
  document.title = 'Closures';
  document.body.innerHTML = body;
  const result = extract('whole-page', selectors);
  if (!result.ok) throw new Error('expected content');
  return result;
}

describe('extraction skips a site rule that would remove most of the page (§5a)', () => {
  it('skips a rule matching the article wrapper: the article survives and the rule is reported', () => {
    const result = run(['.post-body']);
    expect(result.textLength).toBeGreaterThan(2000);
    expect(result.html).toContain('Closures let a function keep using');
    expect(result.skippedSiteSelectors).toEqual(['.post-body']);
  });

  it('skips rules that would take the whole document (body, html, everything)', () => {
    const result = run(['body', 'html', 'body > *']);
    expect(result.html).toContain('Closures let a function keep using');
    expect(result.skippedSiteSelectors).toEqual(['body', 'html', 'body > *']);
  });

  it('still applies a small rule in the same run, and does not report it', () => {
    const result = run(['.post-body', '.promo']);
    expect(result.html).not.toContain('PROMO');
    expect(result.skippedSiteSelectors).toEqual(['.post-body']);
  });

  it('reports nothing when every rule is under the limit', () => {
    expect(run(['.promo', '.related']).skippedSiteSelectors).toEqual([]);
  });

  it('ignores an invalid selector as before, without reporting it as skipped', () => {
    const result = run(['div[', '.promo']);
    expect(result.html).not.toContain('PROMO');
    expect(result.skippedSiteSelectors).toEqual([]);
  });

  it('checks each rule on its own: two rules each under the limit both apply', () => {
    // Each half is ~half the filler; together they would be most of the text.
    const body = `<article><h1>T</h1>
      <section class="part-a">${filler}</section>
      <section class="part-b">${filler.slice(0, filler.length / 2)}</section>
      <section class="keep">${filler}${filler}</section></article>`;
    const result = run(['.part-a', '.part-b'], body);
    expect(result.skippedSiteSelectors).toEqual([]);
  });

  it('never applies the check to the built-in noise removal', () => {
    // A page whose text is mostly in <nav>: built-in noise, still removed.
    const nav = `<nav>${filler}${filler}${filler}</nav>`;
    const result = run([], `${nav}<article><h1>T</h1>${filler}</article>`);
    expect(result.skippedSiteSelectors).toEqual([]);
    expect(result.textLength).toBeLessThan(5000);
  });

  it('selection capture reports no skipped rules', () => {
    document.body.innerHTML = '<p id="p">Selected words here.</p>';
    const range = document.createRange();
    range.selectNodeContents(document.getElementById('p')!);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    const result = extract('selection', ['.anything']);
    expect(result.ok && result.skippedSiteSelectors).toEqual([]);
  });
});

describe('REGRESSION: rules under the limit behave exactly as before (§5a)', () => {
  // "Before" = what extraction always did: remove every match, then run
  // Readability. Doing that removal by hand and extracting with no rules must
  // give byte-identical output to passing the same rules in.
  it.each([[['.promo']], [['.related']], [['.promo', '.related']], [['p:first-of-type']]])(
    'rules %j: identical html, title and text length',
    (rules) => {
      const withRules = run(rules);

      document.body.innerHTML = PAGE;
      for (const rule of rules) document.querySelectorAll(rule).forEach((el) => el.remove());
      const handRemoved = extract('whole-page', []);
      if (!handRemoved.ok) throw new Error('expected content');

      expect(withRules.html).toBe(handRemoved.html);
      expect(withRules.title).toBe(handRemoved.title);
      expect(withRules.textLength).toBe(handRemoved.textLength);
    },
  );
});
