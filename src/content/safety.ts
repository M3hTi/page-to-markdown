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
