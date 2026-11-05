import { beforeAll, describe, expect, it } from 'vitest';
import { buildCandidates } from '@/picker/selector';
import { prepareRuleCheck } from '@/content/safety';
import type { CaptureMode, ExtractionResult } from '@/types';

// The picker's 50% check and extraction's must agree by construction: both
// measure a rule against the page AFTER the built-in pre-clean, through one
// shared function. Found in a real-browser probe on MDN, where nav, sidebar
// and footer are about half the page text: measured against the whole page the
// article body was 47% (picker accepted it), against the cleaned page 97%
// (extraction skipped it), so the picker offered a rule extraction never runs.

type Extract = (mode?: CaptureMode, siteSelectors?: string[]) => ExtractionResult;
let extract: Extract;

beforeAll(async () => {
  await import('@/content/extract');
  extract = (window as unknown as { __pageToMarkdownExtract: Extract }).__pageToMarkdownExtract;
});

const PARA = '<p>Closures let a function keep using the variables of the scope it was created in.</p>';
const ARTICLE = Array(40).fill(PARA).join('');
const LINKS = `<ul>${Array(60).fill('<li><a href="#">Reference page link</a></li>').join('')}</ul>`;

/** Shaped like MDN: nav + sidebar + footer hold more text than the article. */
const MDN_LIKE = `
  <header class="top-bar"><nav class="main-menu">${LINKS}</nav></header>
  <main id="content" class="layout__content">
    <div class="layout__body"><h1>Closures</h1>${ARTICLE}
      <div class="notecard note"><p>Note: closures keep their scope alive.</p></div>
    </div>
    <aside class="layout__sidebar">${LINKS}</aside>
  </main>
  <footer class="site-footer">${LINKS}${LINKS}</footer>`;

/** The pages the existing extraction and picker tests use, with the file each comes from. */
const FILLER = Array(30)
  .fill('<p>Closures let a function keep using the variables of the scope it was created in, long after that scope has returned.</p>')
  .join('\n');
const PAGES: Record<string, string> = {
  'MDN-like (this file)': MDN_LIKE,
  'extraction-safety: layout/post-body/promo/related': `
    <div class="layout"><article class="post-body"><h1>Closures</h1>${FILLER}
      <div class="promo"><p>PROMO Subscribe to our premium plan for more tips.</p></div>${FILLER}
    </article><div class="related"><p>RELATED Five more articles you might like.</p></div></div>`,
  'extraction-pipeline: callout aside': `<article><h1>Variables</h1>${FILLER}
      <aside class="warning"><p>Reserved words must not be used as variable names.</p></aside>${FILLER}</article>`,
  'picker-selector: related-posts x4': `<main><article class="post-body">${ARTICLE}</article>
      <aside class="related-posts" id="related-top"><p>Related one.</p></aside>
      ${'<aside class="related-posts"><p>Related two.</p></aside>'.repeat(3)}</main>`,
  'picker-selector: cards + promo': `<main>${Array(12).fill(`<div class="card">${ARTICLE}</div>`).join('')}
      <div class="card promo"><p>Buy now.</p></div></main>`,
  'picker-selector: nested card/teaser': `<div class="card"><article>${ARTICLE}</article>
      <div class="teaser">${ARTICLE}${ARTICLE}${ARTICLE}<div class="card teaser"><p>Buy now.</p></div></div></div>`,
  'picker-selector: widget-box': `<main><article class="post-body">${ARTICLE}</article>
      <div class="widget-box"><div><span>Tiny unnamed thing</span></div></div></main>`,
};

function load(html: string) {
  document.title = 'Test page';
  document.body.className = '';
  document.body.innerHTML = html;
}

const empty = { exact: null, similar: null };

describe('the picker measures against the page after built-in noise removal', () => {
  it('rejects the article body on a page whose nav, sidebar and footer are about half the text', () => {
    load(MDN_LIKE);
    expect(buildCandidates(document.querySelector('div.layout__body')!, document)).toEqual(empty);
    expect(buildCandidates(document.querySelector('main#content')!, document)).toEqual(empty);
    // ...while small picks on the same page still get a rule.
    expect(buildCandidates(document.querySelector('div.notecard')!, document).exact?.selector).toBe(
      'div.notecard',
    );
  });
});

describe('for the same page and rule, the picker accepts it if and only if extraction applies it', () => {
  it.each(Object.entries(PAGES))('%s', (_name, html) => {
    load(html);
    const disagreements: string[] = [];
    let compared = 0;
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      const unfiltered = buildCandidates(el, document, { ignoreSize: true });
      const accepted = buildCandidates(el, document);
      for (const candidate of [unfiltered.exact, unfiltered.similar]) {
        if (!candidate) continue;
        const pickerAccepts =
          accepted.exact?.selector === candidate.selector ||
          accepted.similar?.selector === candidate.selector;
        const result = extract('whole-page', [candidate.selector]);
        if (!result.ok) throw new Error(`no content for ${candidate.selector}`);
        const extractionApplies = !result.skippedSiteSelectors?.includes(candidate.selector);
        compared += 1;
        if (pickerAccepts !== extractionApplies) {
          disagreements.push(`${candidate.selector}: picker ${pickerAccepts}, extraction ${extractionApplies}`);
        }
      }
    }
    expect(compared).toBeGreaterThan(0);
    expect(disagreements).toEqual([]);
  });
});

describe('a page with no text left to measure (0/0) never lets a whole-page rule through', () => {
  const cases: Array<[string, string, string]> = [
    ['an empty page', '<main><div class="page-shell"></div></main>', 'div.page-shell'],
    [
      'an image-only page',
      '<main><div class="gallery"><img src="a.png" alt=""><img src="b.png" alt=""></div></main>',
      'div.gallery',
    ],
    [
      'a page whose text is all noise',
      `<nav>${LINKS}</nav><div class="shell"><p></p><footer>${LINKS}</footer></div>`,
      'div.shell',
    ],
  ];

  it.each(cases)('%s: the shared check rejects the rule', (_name, html, selector) => {
    load(html);
    expect(prepareRuleCheck(document).removesTooMuch(selector)).toBe(true);
  });

  it.each(cases)('%s: the picker offers no rule for it', (_name, html, selector) => {
    load(html);
    const el = document.querySelector(selector)!;
    expect(buildCandidates(el, document)).toEqual(empty);
    // There *is* a stable name; only the size check refused it.
    expect(buildCandidates(el, document, { ignoreSize: true }).exact?.selector).toBe(selector);
  });

  it('a rule that matches nothing still never counts as too much', () => {
    load('<main><div class="wrapper"></div></main>');
    expect(prepareRuleCheck(document).removesTooMuch('.not-on-this-page')).toBe(false);
  });
});
