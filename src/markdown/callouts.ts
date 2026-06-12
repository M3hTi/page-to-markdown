/** The five alert kinds GitHub renders with icons and colored borders. */
export type AlertKind = 'NOTE' | 'TIP' | 'IMPORTANT' | 'WARNING' | 'CAUTION';

// Checked in priority order so e.g. "alert alert-warning" resolves to
// WARNING (specific) rather than NOTE (generic container word).
const KIND_TOKENS: Array<[AlertKind, Set<string>]> = [
  ['CAUTION', new Set(['caution', 'danger', 'error'])],
  ['WARNING', new Set(['warning', 'warn', 'attention'])],
  ['IMPORTANT', new Set(['important'])],
  ['TIP', new Set(['tip', 'hint'])],
  ['NOTE', new Set(['note', 'info', 'notice'])],
  // Generic admonition containers with no recognizable type.
  ['NOTE', new Set(['callout', 'admonition', 'alert'])],
];

/**
 * Detects whether an element is a callout/admonition box based on its class
 * or role attribute, and maps it to a GitHub alert kind. Classes are split
 * on non-letters so BEM-ish names like "important_info" still tokenize.
 */
export function calloutKind(el: Element): AlertKind | null {
  const haystack = `${el.getAttribute('class') ?? ''} ${el.getAttribute('role') ?? ''}`;
  const tokens = new Set(haystack.toLowerCase().split(/[^a-z]+/));
  for (const [kind, words] of KIND_TOKENS) {
    for (const word of words) {
      if (tokens.has(word)) return kind;
    }
  }
  return null;
}
