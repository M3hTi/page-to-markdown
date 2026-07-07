import type { SiteOverrides } from '@/types';

/**
 * Trims and lowercases a user-typed hostname (P2-1). `location.hostname` is
 * always lowercase per the URL spec, so normalizing on write is what makes
 * the read-side exact match reliable regardless of how the user typed it.
 */
export function normalizeHostname(input: string): string {
  return input.trim().toLowerCase();
}

/**
 * True when `hostname` is a bare hostname — no scheme, path, port, userinfo,
 * query, or fragment. Delegates to the platform's own URL parser rather than
 * a hand-rolled regex: parse it as the authority of a throwaway http URL,
 * then require every other URL component to be empty and the hostname to
 * round-trip exactly (a malformed input like "https://example.com" parses to
 * some other hostname fragment internally, which will never equal the full
 * original string, so it's rejected regardless of the exact parse internals).
 */
export function isBareHostname(hostname: string): boolean {
  if (!hostname) return false;
  let url: URL;
  try {
    url = new URL(`http://${hostname}`);
  } catch {
    return false;
  }
  return (
    url.hostname === hostname &&
    url.pathname === '/' &&
    url.search === '' &&
    url.hash === '' &&
    url.port === '' &&
    url.username === '' &&
    url.password === ''
  );
}

/** Splits a selectors textarea into one trimmed selector per non-blank line. */
export function parseSelectorsInput(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/**
 * True when the browser's own `querySelector` accepts `selector` — the
 * extension maintains no compatibility layer or allow-list of its own.
 * Pseudo-elements (`::before`, `::after`) are expected to be rejected here
 * as a side effect of the DOM Selectors API's own throwing behavior, not
 * special-case code.
 */
export function isValidSelector(selector: string): boolean {
  // jsdom doesn't throw for pseudo-elements like Chrome does, so we need this
  // explicit check — but only outside quoted strings, since "::" can appear
  // legitimately inside an attribute-value selector (e.g. [data-foo="a::b"]).
  const withoutQuotedStrings = selector.replace(/(['"])(?:(?!\1).)*\1/g, '');
  if (/::/.test(withoutQuotedStrings)) return false;
  try {
    document.createElement('div').querySelector(selector);
    return true;
  } catch {
    return false;
  }
}

/** `overrides[hostname] ?? []` — the read-side lookup extraction uses. */
export function getSiteSelectorsForHostname(overrides: SiteOverrides, hostname: string): string[] {
  return overrides[hostname] ?? [];
}
