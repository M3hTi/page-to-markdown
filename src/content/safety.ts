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

/** Callout boxes are often authored as <aside class="warning">; the bare
 * `aside` noise rule must not take them (the converter turns them into alerts).
 * Any other built-in rule (a cookie-banner class, an enclosing <nav>) still does. */
function keptCallout(selector: string, el: Element): boolean {
  return selector === 'aside' && calloutKind(el) !== null;
}

/**
 * True when the built-in noise pass removes `el`, itself or through an
 * ancestor. The same rule prepareRuleCheck applies, so the picker's "already
 * removed automatically" agrees with extraction by construction.
 */
export function isBuiltInNoise(el: Element): boolean {
  for (let node: Element | null = el; node; node = node.parentElement) {
    for (const selector of NOISE_SELECTORS) {
      try {
        if (node.matches(selector) && !keptCallout(selector, node)) return true;
      } catch {
        // Same tolerance as the noise pass.
      }
    }
  }
  return false;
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
 * against the page after the built-in noise pass (callout asides kept, with
 * their original tags), never the raw document.body: on pages whose menus and footers
 * hold half the text (MDN), the raw body made the article look small enough
 * to pick, and extraction then skipped the rule every time.
 */
export function prepareRuleCheck(doc: Document): RuleCheck {
  const copy = doc.cloneNode(true) as Document;

  for (const selector of NOISE_SELECTORS) {
    try {
      copy.querySelectorAll(selector).forEach((el) => {
        if (!keptCallout(selector, el)) el.remove();
      });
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
