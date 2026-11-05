import { Readability } from '@mozilla/readability';
import type { CaptureMode, ExtractionResult } from '@/types';
import { prepareRuleCheck } from '@/content/safety';

// Selection capture: serialize the user's current selection straight to the
// ExtractionSuccess shape. No Readability, NOISE_SELECTORS, or thin-content
// retry — those are extraction-layer heuristics the PRD deliberately bypasses
// for a hand-made selection (the user's pick is authoritative). Emptiness is
// judged downstream from the produced Markdown, not text length, so an
// image-only selection (zero text) is still returned.
function extractSelection(): ExtractionResult {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) {
    return { ok: false, reason: 'no-content' };
  }
  const container = document.createElement('div');
  container.appendChild(selection.getRangeAt(0).cloneContents());
  return {
    ok: true,
    title: document.title || 'Untitled page',
    byline: null,
    url: location.href,
    html: container.innerHTML,
    textLength: selection.toString().trim().length,
    skippedSiteSelectors: [],
  };
}

function extractPage(mode: CaptureMode = 'whole-page', siteSelectors: string[] = []): ExtractionResult {
  if (mode === 'selection') return extractSelection();

  // Readability mutates the DOM it parses, so it gets the pre-cleaned copy.
  // Site rules are user-made and outlive the layout they were made for, so
  // each is re-checked here, every time, by the same shared check the picker
  // uses (picker spec §5a). One that would take most of the page is skipped
  // and reported, never applied.
  const { copy: clone, removesTooMuch } = prepareRuleCheck(document);
  const skippedSiteSelectors: string[] = [];
  for (const selector of siteSelectors) {
    if (removesTooMuch(selector)) {
      skippedSiteSelectors.push(selector);
      continue;
    }
    try {
      clone.querySelectorAll(selector).forEach((el) => el.remove());
    } catch {
      // An invalid site selector must not abort extraction.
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
    skippedSiteSelectors,
  };
}

// The popup injects this bundled file, then calls the exposed function via a
// second executeScript({ func }) call to get a cleanly serialized result.
// Both injections share the same isolated world, so window works as a bridge.
declare global {
  interface Window {
    __pageToMarkdownExtract?: (mode?: CaptureMode, siteSelectors?: string[]) => ExtractionResult;
  }
}
window.__pageToMarkdownExtract = extractPage;
