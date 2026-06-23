/** The five alert kinds GitHub renders with icons and colored borders. */
export type AlertKind = 'NOTE' | 'TIP' | 'IMPORTANT' | 'WARNING' | 'CAUTION';

// Checked in priority order so e.g. "alert alert-warning" resolves to
// WARNING (specific) rather than NOTE (generic container word).
// Note 'error' has no GitHub alert kind of its own; it maps to CAUTION
// alongside danger/caution by design (same severity bucket).
const KIND_TOKENS: Array<[AlertKind, Set<string>]> = [
  ['CAUTION', new Set(['caution', 'danger', 'error'])],
  ['WARNING', new Set(['warning', 'warn', 'attention'])],
  ['IMPORTANT', new Set(['important'])],
  ['TIP', new Set(['tip', 'hint'])],
  ['NOTE', new Set(['note', 'info', 'notice'])],
  // Generic admonition containers with no recognizable type.
  ['NOTE', new Set(['callout', 'admonition', 'alert'])],
];

// Generic English words that frequently appear as incidental sub-tokens of
// non-callout class names (relatedINFO, ALERT-dismissible, ERROR-message), so
// they count as a callout ONLY when they stand alone as a whole class token or
// the exact role value — never as a fragment of a compound name. Every other
// keyword is callout jargon, safe to match anywhere in the letter-split
// (alert-WARNING, callout-IMPORTANT, important_WARN).
const WEAK_KEYWORDS = new Set(['note', 'info', 'notice', 'alert', 'error']);

/**
 * Detects whether an element is a callout/admonition box based on its class
 * or role attribute, and maps it to a GitHub alert kind. Strong keywords match
 * any letter-run sub-token (so "alert-warning" yields "warning"); weak keywords
 * match only a standalone class token or the exact role value (so "related-info"
 * is not mistaken for a callout).
 */
export function calloutKind(el: Element): AlertKind | null {
  const className = (el.getAttribute('class') ?? '').toLowerCase();
  const role = (el.getAttribute('role') ?? '').toLowerCase();
  const subTokens = new Set(`${className} ${role}`.split(/[^a-z]+/));
  const standalone = new Set([...className.split(/\s+/), role].filter(Boolean));
  for (const [kind, words] of KIND_TOKENS) {
    for (const word of words) {
      const matched = WEAK_KEYWORDS.has(word) ? standalone.has(word) : subTokens.has(word);
      if (matched) return kind;
    }
  }
  return null;
}
