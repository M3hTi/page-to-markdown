import { calloutKind } from '@/markdown/callouts';
import { NOISE_SELECTORS } from '@/content/noise';

/**
 * Extraction-time guard for site rules (picker spec §5a). A rule keeps running
 * on every later visit, and a redesign can move its class onto the element
 * that wraps the article. A rule whose matches hold more than this share of
 * the page's text is skipped rather than allowed to empty the export.
 * Shared with the element picker, so both use one threshold.
 */
export const MAX_REMOVED_TEXT_SHARE = 0.5;

/** Text length with whitespace runs collapsed, so layout indentation doesn't count. */
export function textLength(node: Node | null | undefined): number {
  return (node?.textContent ?? '').replace(/\s+/g, ' ').trim().length;
}

/**
 * Share of the page's body text inside `selector`'s OUTERMOST matches (a match
 * nested in another match counts once). `html` and `body` themselves count as
 * the whole page. An invalid selector, or a page with no text, yields 0.
 */
export function removedTextShare(
  doc: Document,
  selector: string,
  baseline: number = textLength(doc.body),
): number {
  if (baseline === 0) return 0;
  let matches: Element[];
  try {
    matches = Array.from(doc.querySelectorAll(selector));
  } catch {
    return 0;
  }
  if (matches.some((m) => m === doc.documentElement || m === doc.body)) return 1;
  const matched = new Set(matches);
  let removed = 0;
  for (const match of matches) {
    let nested = false;
    for (let p = match.parentElement; p && !nested; p = p.parentElement) nested = matched.has(p);
    if (!nested) removed += textLength(match);
  }
  return Math.min(1, removed / baseline);
}

export interface RuleCheck {
  /** A copy of the page after the built-in pre-clean: exactly what site rules,
   * and then Readability, run against. */
  copy: Document;
  /** True when `selector` matches something and would take more than
   * MAX_REMOVED_TEXT_SHARE of the copy's text, measured against the text the
   * copy had when prepared. With no text left to measure (empty, image-only
   * or all-noise pages) any matching rule counts as too much: 0/0 proves
   * nothing is safe. An invalid selector matches nothing, so it never is. */
  removesTooMuch(selector: string): boolean;
}

/**
 * THE site-rule size check (picker spec §5, §5a), shared by extraction and the
 * element picker so the two agree by construction. Both measure a rule
 * against the page after the built-in pre-clean (callout asides kept, noise
 * removed), never the raw document.body: on pages whose menus and footers
 * hold half the text (MDN), the raw body made the article look small enough
 * to pick, and extraction then skipped the rule every time.
 */
export function prepareRuleCheck(doc: Document): RuleCheck {
  const copy = doc.cloneNode(true) as Document;

  // Readability unconditionally deletes every <aside> from the article (its
  // _prepArticle step calls _clean(content, "aside")), so a callout authored as
  // <aside class="warning"> would be lost before the converter ever sees it.
  // Rewrite callout-bearing asides to <section> (preserving the class/role hints
  // the converter reads) BEFORE Readability runs; the remaining non-callout
  // asides still fall through to NOISE_SELECTORS removal. <section> rather than
  // <div> because Readability collapses a <div> that wraps a single <p> into the
  // bare <p>, which would discard the class hint; that collapse is DIV-only, so
  // the hint survives on a <section>.
  for (const aside of Array.from(copy.querySelectorAll('aside'))) {
    if (calloutKind(aside) === null) continue;
    const section = copy.createElement('section');
    const cls = aside.getAttribute('class');
    if (cls) section.setAttribute('class', cls);
    const role = aside.getAttribute('role');
    if (role) section.setAttribute('role', role);
    section.innerHTML = aside.innerHTML;
    aside.replaceWith(section);
  }

  for (const selector of NOISE_SELECTORS) {
    try {
      copy.querySelectorAll(selector).forEach((el) => el.remove());
    } catch {
      // An exotic selector failure must not abort extraction.
    }
  }

  const baseline = textLength(copy.body);
  return {
    copy,
    removesTooMuch(selector: string): boolean {
      let matches: boolean;
      try {
        matches = copy.querySelector(selector) !== null;
      } catch {
        return false;
      }
      if (!matches) return false;
      return baseline === 0 || removedTextShare(copy, selector, baseline) > MAX_REMOVED_TEXT_SHARE;
    },
  };
}
