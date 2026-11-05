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

export interface OverrideCardInput {
  id: string;
  hostname: string;
  selectorsText: string;
}

/** Hostnames (already normalized) that appear on more than one card. */
export function findDuplicateHostnames(hostnames: string[]): Set<string> {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const hostname of hostnames) {
    if (seen.has(hostname)) duplicates.add(hostname);
    seen.add(hostname);
  }
  return duplicates;
}

export function overridesByteSize(overrides: SiteOverrides): number {
  return new TextEncoder().encode(JSON.stringify(overrides)).length;
}

export function exceedsQuota(overrides: SiteOverrides, limitBytes: number): boolean {
  return overridesByteSize(overrides) > limitBytes;
}

export type AddSelectorResult =
  | { ok: true; overrides: SiteOverrides }
  | { ok: false; reason: 'duplicate' | 'invalid' | 'quota' };

/**
 * Adds ONE selector for ONE host (the element picker's write, spec §6). Same
 * rules as a typed rule: a bare, already-normalized hostname (the picker
 * passes location.hostname), a selector the options page would accept, no
 * duplicate, and the sync quota. Never mutates `overrides`.
 */
export function withSelectorAdded(
  overrides: SiteOverrides,
  hostname: string,
  selector: string,
  quotaLimitBytes: number,
): AddSelectorResult {
  if (!isBareHostname(hostname) || !isValidSelector(selector)) return { ok: false, reason: 'invalid' };
  const current = overrides[hostname] ?? [];
  if (current.includes(selector)) return { ok: false, reason: 'duplicate' };
  const next = { ...overrides, [hostname]: [...current, selector] };
  return exceedsQuota(next, quotaLimitBytes) ? { ok: false, reason: 'quota' } : { ok: true, overrides: next };
}

/** Undo of withSelectorAdded: drops the host key with its last selector, and
 * returns the same map (by identity) when there is nothing to remove. */
export function withSelectorRemoved(
  overrides: SiteOverrides,
  hostname: string,
  selector: string,
): SiteOverrides {
  const current = overrides[hostname];
  if (!current?.includes(selector)) return overrides;
  const { [hostname]: _removed, ...rest } = overrides;
  const remaining = current.filter((s) => s !== selector);
  return remaining.length > 0 ? { ...rest, [hostname]: remaining } : rest;
}

/** Loads a stored SiteOverrides map into editable cards for the options page. */
export function overridesToCards(overrides: SiteOverrides): OverrideCardInput[] {
  return Object.entries(overrides).map(([hostname, selectors]) => ({
    id: crypto.randomUUID(),
    hostname,
    selectorsText: selectors.join('\n'),
  }));
}

export type ValidateOverridesResult =
  | { ok: true; overrides: SiteOverrides }
  | { ok: false; cardErrors: Map<string, string[]>; quotaError: string | null };

/**
 * The entire Save-flow validation as one pure function: drop wholly-empty
 * cards, normalize + validate hostnames, validate selectors, check
 * duplicates, check quota. Every applicable error surfaces together in one
 * pass — this is what the options page's Save button calls directly.
 * Returns the final map, keyed by normalized hostnames, only when everything
 * passes; nothing is ever partially saved.
 */
export function validateOverrideCards(
  cards: OverrideCardInput[],
  quotaLimitBytes: number,
): ValidateOverridesResult {
  // Step 0: drop wholly-empty cards (untouched "Add hostname" rows). A card
  // with a blank hostname but non-blank selectors is NOT dropped here — it
  // falls through to the hostname-validation check below as a real error.
  const nonEmpty = cards.filter(
    (card) => card.hostname.trim() !== '' || card.selectorsText.trim() !== '',
  );

  const cardErrors = new Map<string, string[]>();
  const addError = (id: string, message: string) => {
    cardErrors.set(id, [...(cardErrors.get(id) ?? []), message]);
  };

  const normalized = nonEmpty.map((card) => ({
    ...card,
    normalizedHostname: normalizeHostname(card.hostname),
  }));

  for (const card of normalized) {
    if (!isBareHostname(card.normalizedHostname)) {
      addError(card.id, `"${card.hostname}" is not a valid hostname (no https://, paths, or ports).`);
    }
  }

  // Duplicate check runs on normalized values so a case-only collision
  // ("Example.com" vs "example.com") is caught, not missed.
  const duplicates = findDuplicateHostnames(normalized.map((c) => c.normalizedHostname));
  for (const card of normalized) {
    if (duplicates.has(card.normalizedHostname)) {
      addError(card.id, `"${card.normalizedHostname}" is used by more than one entry.`);
    }
  }

  const parsedByCard = new Map<string, string[]>();
  for (const card of normalized) {
    const selectors = parseSelectorsInput(card.selectorsText);
    parsedByCard.set(card.id, selectors);
    for (const selector of selectors) {
      if (!isValidSelector(selector)) {
        addError(card.id, `"${selector}" is not a valid CSS selector.`);
      }
    }
  }

  if (cardErrors.size > 0) {
    return { ok: false, cardErrors, quotaError: null };
  }

  const overrides: SiteOverrides = {};
  for (const card of normalized) {
    overrides[card.normalizedHostname] = parsedByCard.get(card.id) ?? [];
  }

  if (exceedsQuota(overrides, quotaLimitBytes)) {
    const size = overridesByteSize(overrides);
    return {
      ok: false,
      cardErrors: new Map(),
      quotaError: `Overrides total ${size} bytes, over the ${quotaLimitBytes}-byte limit. Remove some selectors.`,
    };
  }

  return { ok: true, overrides };
}
