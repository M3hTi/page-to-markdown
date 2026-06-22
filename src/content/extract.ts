import { Readability } from '@mozilla/readability';
import type { ExtractionResult } from '@/types';
import { calloutKind } from '@/markdown/callouts';

// Selectors removed from the clone before Readability runs — common chrome
// (cookie banners, newsletter forms, navs) that Readability sometimes keeps.
const NOISE_SELECTORS = [
  'nav',
  'footer',
  'aside',
  '[class*="cookie"]',
  '[id*="cookie"]',
  '[class*="newsletter"]',
  '[id*="newsletter"]',
  '[class*="advert"]',
  '[id*="advert"]',
  '[role="banner"]',
  '[aria-modal="true"]',
];

function extractPage(): ExtractionResult {
  // Readability mutates the DOM it parses, so always work on a deep clone.
  const clone = document.cloneNode(true) as Document;

  // Readability unconditionally deletes every <aside> from the article (its
  // _prepArticle step calls _clean(content, "aside")), so a callout authored as
  // <aside class="warning"> would be lost before the converter ever sees it.
  // Rewrite callout-bearing asides to <section> (preserving the class/role hints
  // the converter reads) BEFORE Readability runs; the remaining non-callout
  // asides still fall through to NOISE_SELECTORS removal. <section> rather than
  // <div> because Readability collapses a <div> that wraps a single <p> into the
  // bare <p>, which would discard the class hint; that collapse is DIV-only, so
  // the hint survives on a <section>.
  for (const aside of Array.from(clone.querySelectorAll('aside'))) {
    if (calloutKind(aside) === null) continue;
    const section = clone.createElement('section');
    const cls = aside.getAttribute('class');
    if (cls) section.setAttribute('class', cls);
    const role = aside.getAttribute('role');
    if (role) section.setAttribute('role', role);
    section.innerHTML = aside.innerHTML;
    aside.replaceWith(section);
  }

  for (const selector of NOISE_SELECTORS) {
    try {
      clone.querySelectorAll(selector).forEach((el) => el.remove());
    } catch {
      // An exotic selector failure must not abort extraction.
    }
  }

  // keepClasses: Readability strips class attributes by default, which would
  // erase the callout (class="warning") and code-language (class="language-js")
  // hints the popup-side converter relies on.
  const article = new Readability(clone, { keepClasses: true }).parse();
  const text = article?.textContent?.trim() ?? '';
  if (!article || !article.content || text.length === 0) {
    return { ok: false, reason: 'no-content' };
  }

  return {
    ok: true,
    title: article.title?.trim() || document.title || 'Untitled page',
    byline: article.byline ?? null,
    url: location.href,
    html: article.content,
    textLength: text.length,
  };
}

// The popup injects this bundled file, then calls the exposed function via a
// second executeScript({ func }) call to get a cleanly serialized result.
// Both injections share the same isolated world, so window works as a bridge.
declare global {
  interface Window {
    __pageToMarkdownExtract?: () => ExtractionResult;
  }
}
window.__pageToMarkdownExtract = extractPage;
