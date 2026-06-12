// Specific types win over generic container words, so "callout-important"
// is rendered as "Important", not "Note".
const SPECIFIC_RE = /\b(note|warning|tip|important|info)\b/i;
const GENERIC_RE = /\b(callout|admonition)\b/i;

/**
 * Detects whether an element is a callout/admonition box based on its
 * class or role attribute. Returns the capitalized callout type or null.
 */
export function calloutType(el: Element): string | null {
  const haystack = `${el.getAttribute('class') ?? ''} ${el.getAttribute('role') ?? ''}`;
  const specific = haystack.match(SPECIFIC_RE);
  if (specific) {
    const word = specific[1].toLowerCase();
    return word.charAt(0).toUpperCase() + word.slice(1);
  }
  if (GENERIC_RE.test(haystack)) return 'Note';
  return null;
}
