import { Readability } from '@mozilla/readability';
import type { CaptureMode, ExtractionResult } from '@/types';
import { calloutKind } from '@/markdown/callouts';
import { MAX_REMOVED_TEXT_SHARE, removedTextShare, textLength } from '@/content/safety';

// Targeted safety net for boilerplate Readability does NOT reliably strip on
// its own — cookie/GDPR consent bars, ad slots, newsletter signup forms.
//
// Matched by EXACT class/id token ([class~="..."]), never substring
// ([class*="..."]). Substring matching was the #3 bug: it deleted innocent
// content whose class merely CONTAINS a stem — a cooking blog's "cookie-recipe",
// an article's "advertising-history", a "newsletter-archive". Exact-token
// matching only fires on the whole compound, so those survive while
// "cookie-consent" is still removed.
//
// To suppress an exotic banner that leaks through, add its exact class/id token
// here — normally a specific compound (e.g. "cookie-consent-banner"), NEVER a
// bare stem ("cookie", "ad", "advert"), which collide with content (shadow,
// gradient, padding, address, header…). The one exception is a token that is
// itself collision-free — e.g. "gdpr", which never appears innocently in
// article content — so the bare "gdpr" entry below is deliberate and safe.
//
// Because [class~=] / [id~=] match a WHOLE token (not a substring), a banner
// whose only class is a longer compound like "cookie-consent-banner" is NOT
// caught by "cookie-consent" — so common longer forms are listed explicitly.
// This is a targeted net, not exhaustive; Readability is the backstop for
// exotic variants (e.g. Google Publisher Tag's dynamic "div-gpt-ad-…" ids).
const NOISE_CLASS_TOKENS = [
  // Cookie / GDPR consent UI (standalone tokens + common longer compounds)
  'cookie-consent',
  'cookie-consent-banner',
  'cookie-consent-container',
  'cookie-banner',
  'cookie-bar',
  'cookie-notice',
  'cookie-notice-container',
  'cookie-notification',
  'cookie-policy',
  'cookie-settings',
  'cookie-preferences',
  'cookie-law',
  'cookie-law-info-bar', // WP "GDPR Cookie Consent" plugin uses this exact id
  'gdpr', // deliberate bare-token exception: collision-free, never innocent content
  'gdpr-banner',
  'consent-banner',
  // Consent-management platform vendors (collision-free; CMPs often use these
  // as ids, e.g. #onetrust-banner-sdk — hence the [id~=] expansion below)
  'onetrust-banner-sdk',
  'onetrust-consent-sdk',
  'osano-cm-window',
  // Newsletter / subscription signup
  'newsletter-signup',
  'newsletter-form',
  'newsletter-subscribe',
  'newsletter-subscription',
  'newsletter-cta',
  // Ad slots — specific tokens only; never bare "ad"/"advert", which collide
  // with shadow, gradient, header, padding, address…
  'advertisement',
  'ad-slot',
  'ad-banner',
  'ad-container',
  'ad-unit',
  'adsbygoogle',
  'google-ad',
];

// Element/role selectors are safe as-is (not substring class matches): nav /
// footer / aside chrome, the ARIA banner landmark (masthead) and open modals.
// The compound tokens above are expanded to exact-token class AND id selectors.
const NOISE_SELECTORS = [
  'nav',
  'footer',
  'aside',
  '[role="banner"]',
  '[aria-modal="true"]',
  ...NOISE_CLASS_TOKENS.flatMap((token) => [`[class~="${token}"]`, `[id~="${token}"]`]),
];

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

  // Site rules are user-made and outlive the layout they were made for, so
  // each is re-checked here, every time, against the text left after the
  // built-in pass (picker spec §5a). One that would take most of the page is
  // skipped and reported, never applied.
  const baseline = textLength(clone.body);
  const skippedSiteSelectors: string[] = [];
  for (const selector of siteSelectors) {
    if (removedTextShare(clone, selector, baseline) > MAX_REMOVED_TEXT_SHARE) {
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
