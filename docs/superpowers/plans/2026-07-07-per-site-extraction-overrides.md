# Per-Site Extraction Overrides Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a user maintain a per-hostname list of extra CSS selectors that get stripped from a page before Readability runs, configured on a new options page, with zero new permissions.

**Architecture:** Pure validation/normalization functions in `src/options/site-overrides-logic.ts` (hostname format, selector format, duplicate detection, quota check, and one orchestrating `validateOverrideCards` that runs the whole Save-flow as a single testable unit) sit behind a thin `chrome.storage.sync` wrapper (`src/utils/site-overrides.ts`) and a small presentational card component (`src/options/components/HostnameCard.tsx`). The options page (`src/options/OptionsApp.tsx`) wires these together; it is intentionally untested, matching this repo's existing precedent that top-level orchestrating pages (`Popup.tsx`) aren't unit tested while the pure logic and presentational pieces they use are. The extraction pipeline (`src/content/extract.ts`) gains one new optional parameter that merges into its existing noise-removal loop.

**Tech Stack:** TypeScript (strict), React 18, Vitest + jsdom + react-dom (no RTL, matching existing test files), Tailwind, `@crxjs/vite-plugin` (auto-discovers the new `options_ui.page` HTML entry — confirmed by reading `node_modules/@crxjs/vite-plugin/dist/index.d.ts`, which reads `manifest.options_ui?.page`). No new npm dependencies.

## Global Constraints

- **Hostname matching is exact only**, against a **normalized** (trimmed, lowercased) stored key — normalize before comparing or storing, never after.
- **Only bare hostnames are accepted as input** — reject any value containing a scheme, path, port, userinfo, query, or fragment, via the platform's own `URL` parser (no hand-rolled regex).
- **Selector validation delegates entirely to the browser's native `querySelector`** — no extension-maintained compatibility layer or allow-list. Pseudo-elements are expected to be rejected as a side effect of the DOM Selectors API's own throwing behavior, not via special-case code — but this must be verified empirically by the test in Task 1, not assumed.
- **All Save-time validation errors surface together in one pass** — never gate on the first failure found.
- Storage: new `chrome.storage.sync` key `page-to-markdown-site-overrides`, separate from the existing `page-to-markdown-settings` key. Quota-guarded against `chrome.storage.sync.QUOTA_BYTES_PER_ITEM` (8192 bytes) — reject the save with an error, never silently truncate.
- Manifest: add `options_ui: { page: 'src/options/index.html', open_in_tab: true }`. **No new permission** — options pages don't require one.
- `extractSelection()` / selection-mode capture is **completely untouched**. The new `siteSelectors` parameter only affects the whole-page branch of `extractPage`.
- TDD RED-first for every task with a test: write the failing test, run it and confirm it fails for the right reason, implement minimally, run it and confirm it passes, commit.
- All test files live under `src/tests/` (matching `vitest.config.ts`'s `include: ['src/tests/**/*.test.{ts,tsx}']`) — never colocated with source.
- No new runtime or dev dependencies.

---

## Task 1: Hostname and selector primitives

**Files:**
- Modify: `src/types/index.ts`
- Create: `src/options/site-overrides-logic.ts`
- Test: `src/tests/site-overrides-logic.test.ts`

**Interfaces:**
- Produces: `SiteOverrides` type (`Record<string, string[]>`); `normalizeHostname(input: string): string`; `isBareHostname(hostname: string): boolean`; `parseSelectorsInput(text: string): string[]`; `isValidSelector(selector: string): boolean`; `getSiteSelectorsForHostname(overrides: SiteOverrides, hostname: string): string[]`.

- [ ] **Step 1: Write the failing tests**

Create `src/tests/site-overrides-logic.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  normalizeHostname,
  isBareHostname,
  parseSelectorsInput,
  isValidSelector,
  getSiteSelectorsForHostname,
} from '@/options/site-overrides-logic';
import type { SiteOverrides } from '@/types';

describe('normalizeHostname (P2-1)', () => {
  it('trims surrounding whitespace', () => {
    expect(normalizeHostname('  example.com  ')).toBe('example.com');
  });

  it('lowercases mixed-case input', () => {
    expect(normalizeHostname('Example.COM')).toBe('example.com');
  });

  it('collapses whitespace and case together to the same value', () => {
    expect(normalizeHostname(' Example.com ')).toBe(normalizeHostname('example.com'));
  });
});

describe('isBareHostname (P2-1)', () => {
  it('accepts a plain hostname', () => {
    expect(isBareHostname('example.com')).toBe(true);
  });

  it('accepts a multi-label hostname', () => {
    expect(isBareHostname('blog.example.co.uk')).toBe(true);
  });

  it('rejects a value with a scheme', () => {
    expect(isBareHostname('https://example.com')).toBe(false);
  });

  it('rejects a value with a path', () => {
    expect(isBareHostname('example.com/path')).toBe(false);
  });

  it('rejects a value with a port', () => {
    expect(isBareHostname('example.com:8080')).toBe(false);
  });

  it('rejects a value with userinfo', () => {
    expect(isBareHostname('user@example.com')).toBe(false);
  });

  it('rejects a value with a query string', () => {
    expect(isBareHostname('example.com?x=y')).toBe(false);
  });

  it('rejects a value with a fragment', () => {
    expect(isBareHostname('example.com#section')).toBe(false);
  });

  it('rejects an empty string', () => {
    expect(isBareHostname('')).toBe(false);
  });
});

describe('parseSelectorsInput (P2-1)', () => {
  it('splits on newlines', () => {
    expect(parseSelectorsInput('.ad-banner\naside.related')).toEqual(['.ad-banner', 'aside.related']);
  });

  it('trims each line', () => {
    expect(parseSelectorsInput('  .ad-banner  \n  aside.related  ')).toEqual([
      '.ad-banner',
      'aside.related',
    ]);
  });

  it('drops blank lines', () => {
    expect(parseSelectorsInput('.ad-banner\n\n\naside.related\n')).toEqual([
      '.ad-banner',
      'aside.related',
    ]);
  });

  it('returns an empty array for empty input', () => {
    expect(parseSelectorsInput('')).toEqual([]);
  });

  it('returns an empty array for whitespace-only input', () => {
    expect(parseSelectorsInput('   \n  \n')).toEqual([]);
  });
});

describe('isValidSelector (P2-1)', () => {
  it('accepts a simple class selector', () => {
    expect(isValidSelector('.ad-banner')).toBe(true);
  });

  it('accepts a modern relational selector (:has)', () => {
    expect(isValidSelector(':has(.advertisement)')).toBe(true);
  });

  it('accepts a complex structural selector', () => {
    expect(isValidSelector('body > div:nth-child(3)')).toBe(true);
  });

  it('accepts a root-level selector', () => {
    expect(isValidSelector('html')).toBe(true);
  });

  it('rejects malformed syntax', () => {
    expect(isValidSelector(':::broken:::')).toBe(false);
  });

  it('rejects a pseudo-element — this is the empirical check for the spec\'s flagged jsdom-vs-Chrome risk: if this fails, jsdom does NOT throw for pseudo-elements the way Chrome does, and isValidSelector needs an explicit rejection added (see spec "Selector semantics")', () => {
    expect(isValidSelector('::before')).toBe(false);
  });
});

describe('getSiteSelectorsForHostname (P2-1)', () => {
  const overrides: SiteOverrides = { 'example.com': ['.ad-banner', 'aside.related'] };

  it('returns the selectors for a matching hostname', () => {
    expect(getSiteSelectorsForHostname(overrides, 'example.com')).toEqual([
      '.ad-banner',
      'aside.related',
    ]);
  });

  it('returns an empty array for a hostname with no entry', () => {
    expect(getSiteSelectorsForHostname(overrides, 'other.com')).toEqual([]);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- src/tests/site-overrides-logic.test.ts`
Expected: FAIL — `Cannot find module '@/options/site-overrides-logic'` (the module doesn't exist yet). This is the correct RED failure; if any test fails for a different reason (e.g. a typo in the test itself), fix the test first.

- [ ] **Step 3: Add the `SiteOverrides` type**

In `src/types/index.ts`, add after the `Settings`/`DEFAULT_SETTINGS` block:

```ts
/** Per-site extraction overrides (P2-1): hostname -> extra CSS selectors
 * removed from the page clone before Readability runs. */
export type SiteOverrides = Record<string, string[]>;
```

- [ ] **Step 4: Implement the primitives**

Create `src/options/site-overrides-logic.ts`:

```ts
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
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm test -- src/tests/site-overrides-logic.test.ts`
Expected: PASS, all tests green. **Pay special attention to the `::before` test** — if it fails, jsdom's selector engine does not throw for pseudo-elements the way Chrome does. In that case, add an explicit guard at the top of `isValidSelector` before the try/catch: `if (/::/.test(selector)) return false;` — then re-run and confirm green, and add a one-line comment explaining jsdom/Chrome parity required the explicit check after all.

- [ ] **Step 6: Full suite + typecheck**

Run: `npm test && npm run typecheck`
Expected: all existing tests still pass (this task only adds new files and one new exported type; nothing existing is modified in a behavior-changing way), typecheck clean.

- [ ] **Step 7: Commit**

```bash
git add src/types/index.ts src/options/site-overrides-logic.ts src/tests/site-overrides-logic.test.ts
git commit -m "Add hostname and selector validation primitives (P2-1)"
```

---

## Task 2: Save-flow orchestration

**Files:**
- Modify: `src/options/site-overrides-logic.ts` (same file as Task 1 — extends it)
- Modify: `src/tests/site-overrides-logic.test.ts` (same file as Task 1 — extends it)

**Interfaces:**
- Consumes: `normalizeHostname`, `isBareHostname`, `parseSelectorsInput`, `isValidSelector` (Task 1, same file).
- Produces: `OverrideCardInput { id: string; hostname: string; selectorsText: string }`; `findDuplicateHostnames(hostnames: string[]): Set<string>`; `overridesByteSize(overrides: SiteOverrides): number`; `exceedsQuota(overrides: SiteOverrides, limitBytes: number): boolean`; `overridesToCards(overrides: SiteOverrides): OverrideCardInput[]`; `ValidateOverridesResult = { ok: true; overrides: SiteOverrides } | { ok: false; cardErrors: Map<string, string[]>; quotaError: string | null }`; `validateOverrideCards(cards: OverrideCardInput[], quotaLimitBytes: number): ValidateOverridesResult`.

- [ ] **Step 1: Write the failing tests**

Append to `src/tests/site-overrides-logic.test.ts` (add to the existing imports at the top, then add these `describe` blocks at the end of the file):

Update the import line at the top of the file to:

```ts
import {
  normalizeHostname,
  isBareHostname,
  parseSelectorsInput,
  isValidSelector,
  getSiteSelectorsForHostname,
  findDuplicateHostnames,
  overridesByteSize,
  exceedsQuota,
  overridesToCards,
  validateOverrideCards,
} from '@/options/site-overrides-logic';
```

Append at the end of the file:

```ts
describe('findDuplicateHostnames (P2-1)', () => {
  it('returns hostnames that appear more than once', () => {
    expect(findDuplicateHostnames(['example.com', 'other.com', 'example.com'])).toEqual(
      new Set(['example.com']),
    );
  });

  it('returns an empty set when all hostnames are unique', () => {
    expect(findDuplicateHostnames(['example.com', 'other.com'])).toEqual(new Set());
  });
});

describe('overridesByteSize / exceedsQuota (P2-1)', () => {
  it('computes the UTF-8 byte size of the serialized map', () => {
    const overrides: SiteOverrides = { 'example.com': ['.ad'] };
    expect(overridesByteSize(overrides)).toBe(
      new TextEncoder().encode(JSON.stringify(overrides)).length,
    );
  });

  it('is over quota when the byte size exceeds the limit', () => {
    const overrides: SiteOverrides = { 'example.com': ['.ad-banner-that-is-somewhat-long'] };
    expect(exceedsQuota(overrides, 10)).toBe(true);
  });

  it('is not over quota when the byte size is within the limit', () => {
    const overrides: SiteOverrides = { 'example.com': ['.ad'] };
    expect(exceedsQuota(overrides, 8192)).toBe(false);
  });
});

describe('overridesToCards (P2-1)', () => {
  it('turns a stored map into one card per hostname, selectors newline-joined', () => {
    const cards = overridesToCards({ 'example.com': ['.ad-banner', 'aside.related'] });
    expect(cards).toHaveLength(1);
    expect(cards[0].hostname).toBe('example.com');
    expect(cards[0].selectorsText).toBe('.ad-banner\naside.related');
    expect(cards[0].id).toBeTruthy();
  });

  it('returns an empty array for an empty map', () => {
    expect(overridesToCards({})).toEqual([]);
  });
});

describe('validateOverrideCards (P2-1)', () => {
  const QUOTA = 8192;

  it('drops a wholly-empty card silently and saves the rest', () => {
    const result = validateOverrideCards(
      [
        { id: 'a', hostname: '', selectorsText: '' },
        { id: 'b', hostname: 'example.com', selectorsText: '.ad-banner' },
      ],
      QUOTA,
    );
    expect(result).toEqual({ ok: true, overrides: { 'example.com': ['.ad-banner'] } });
  });

  it('rejects a blank hostname that has non-blank selectors', () => {
    const result = validateOverrideCards(
      [{ id: 'a', hostname: '', selectorsText: '.ad-banner' }],
      QUOTA,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.cardErrors.get('a')).toBeDefined();
  });

  it('rejects a non-bare hostname (pasted URL)', () => {
    const result = validateOverrideCards(
      [{ id: 'a', hostname: 'https://example.com', selectorsText: '.ad' }],
      QUOTA,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.cardErrors.get('a')?.[0]).toContain('not a valid hostname');
  });

  it('rejects duplicate hostnames, including a case-only duplicate, on both cards', () => {
    const result = validateOverrideCards(
      [
        { id: 'a', hostname: 'Example.com', selectorsText: '.ad' },
        { id: 'b', hostname: 'example.com', selectorsText: '.other' },
      ],
      QUOTA,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.cardErrors.get('a')).toBeDefined();
      expect(result.cardErrors.get('b')).toBeDefined();
    }
  });

  it('rejects an invalid selector', () => {
    const result = validateOverrideCards(
      [{ id: 'a', hostname: 'example.com', selectorsText: '::before' }],
      QUOTA,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.cardErrors.get('a')?.[0]).toContain('not a valid CSS selector');
  });

  it('surfaces a non-bare hostname AND an invalid selector on the same card together, not one at a time', () => {
    const result = validateOverrideCards(
      [{ id: 'a', hostname: 'https://example.com', selectorsText: '::before' }],
      QUOTA,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.cardErrors.get('a')).toHaveLength(2);
  });

  it('rejects when the resulting map would exceed the quota', () => {
    const result = validateOverrideCards(
      [{ id: 'a', hostname: 'example.com', selectorsText: '.ad-banner' }],
      5, // tiny limit, guaranteed to be exceeded
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.quotaError).toBeTruthy();
  });

  it('accepts unique, bare, valid, in-quota input and normalizes the stored keys', () => {
    const result = validateOverrideCards(
      [{ id: 'a', hostname: '  Example.COM  ', selectorsText: '.ad-banner\naside.related' }],
      QUOTA,
    );
    expect(result).toEqual({
      ok: true,
      overrides: { 'example.com': ['.ad-banner', 'aside.related'] },
    });
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- src/tests/site-overrides-logic.test.ts`
Expected: FAIL — `findDuplicateHostnames`, `overridesByteSize`, `exceedsQuota`, `overridesToCards`, `validateOverrideCards` are not exported yet. The Task 1 tests in the same file should still pass.

- [ ] **Step 3: Implement the orchestration**

Append to `src/options/site-overrides-logic.ts`:

```ts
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
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- src/tests/site-overrides-logic.test.ts`
Expected: PASS, all tests green (Task 1's tests plus these).

- [ ] **Step 5: Full suite + typecheck**

Run: `npm test && npm run typecheck`
Expected: all tests pass, typecheck clean.

- [ ] **Step 6: Commit**

```bash
git add src/options/site-overrides-logic.ts src/tests/site-overrides-logic.test.ts
git commit -m "Add Save-flow validation orchestration for site overrides (P2-1)"
```

---

## Task 3: Storage I/O

**Files:**
- Create: `src/utils/site-overrides.ts`
- Test: `src/tests/site-overrides-storage.test.ts`

**Interfaces:**
- Consumes: `SiteOverrides` type, `getSiteSelectorsForHostname` (Task 1, `@/options/site-overrides-logic`).
- Produces: `SITE_OVERRIDES_STORAGE_KEY: string`; `getSiteOverrides(): Promise<SiteOverrides>`; `setSiteOverrides(overrides: SiteOverrides): Promise<void>`; `siteSelectorsForUrl(url: string | undefined, loadOverrides?: () => Promise<SiteOverrides>): Promise<string[]>`.

`getSiteOverrides`/`setSiteOverrides` themselves stay untested — thin `chrome.storage.sync` wiring, matching this repo's existing precedent that `src/popup/hooks/useSettings.ts` and `src/popup/hooks/useExtraction.ts` have no dedicated unit tests for their direct chrome API calls. `siteSelectorsForUrl` is different: it has real branching logic (the URL-parse fallback), so it gets a test — covering only that logic, not the storage read it does on the happy path. To make that possible without mocking a chrome global that doesn't exist in this test environment, `loadOverrides` is an injectable second parameter defaulting to the real `getSiteOverrides`; existing call sites that pass only one argument (Task 4's `Popup.tsx`) are unaffected.

- [ ] **Step 1: Write the failing test**

Create `src/tests/site-overrides-storage.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import { siteSelectorsForUrl } from '@/utils/site-overrides';

// getSiteOverrides/setSiteOverrides stay untested (thin chrome.storage.sync
// wiring, matching useSettings.ts/useExtraction.ts precedent). This covers
// siteSelectorsForUrl's only real logic — the URL-parse fallback branches —
// proven by asserting loadOverrides is never even called for either, not
// just that the return happens to be [].
describe('siteSelectorsForUrl — parse-fallback branches (P2-1)', () => {
  it('resolves to [] without calling loadOverrides when the URL is undefined', async () => {
    const loadOverrides = vi.fn();
    const result = await siteSelectorsForUrl(undefined, loadOverrides);
    expect(result).toEqual([]);
    expect(loadOverrides).not.toHaveBeenCalled();
  });

  it('resolves to [] without calling loadOverrides when the URL is unparseable', async () => {
    const loadOverrides = vi.fn();
    const result = await siteSelectorsForUrl('not a url', loadOverrides);
    expect(result).toEqual([]);
    expect(loadOverrides).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails — read this step carefully, the failure is not where you'd expect**

Run: `npm test -- src/tests/site-overrides-storage.test.ts`
Expected: this command will actually report **PASS**, not a failure — because the module doesn't exist yet at all, so this run fails at import resolution (`Cannot find module '@/utils/site-overrides'`). That import failure IS a valid RED (the feature doesn't exist yet), so confirm you see that specific error, not a green run.

There's a second, subtler trap once the module exists but *before* `loadOverrides` is added to its signature (i.e. don't skip ahead and implement Step 4 without doing this check first if you're re-running mid-task): if `siteSelectorsForUrl` only accepts one parameter, calling it with two extra arguments is **not** a runtime error in JavaScript — the extra argument is silently ignored, so both assertions above would pass *vacuously* against the old single-argument implementation (`loadOverrides` is a `vi.fn()` that's never referenced anywhere, so `.not.toHaveBeenCalled()` is trivially true). `npm test` alone cannot catch this, because Vitest transpiles via esbuild without type-checking. The real RED signal for that specific scenario is:

Run: `npm run typecheck`
Expected (only relevant if you have a one-argument `siteSelectorsForUrl` already in place from a previous attempt): `error TS2554: Expected 1 arguments, but got 2.` at both call sites in the test. If you see this, that confirms the test is correctly wired to fail before the fix — proceed to Step 3. If typecheck is clean with only one parameter declared, stop and re-examine before implementing; a test that can't fail isn't testing anything.

- [ ] **Step 3: Implement the storage module**

Create `src/utils/site-overrides.ts`:

```ts
import type { SiteOverrides } from '@/types';
import { getSiteSelectorsForHostname } from '@/options/site-overrides-logic';

export const SITE_OVERRIDES_STORAGE_KEY = 'page-to-markdown-site-overrides';

export async function getSiteOverrides(): Promise<SiteOverrides> {
  const stored = await chrome.storage.sync.get(SITE_OVERRIDES_STORAGE_KEY);
  return (stored[SITE_OVERRIDES_STORAGE_KEY] as SiteOverrides | undefined) ?? {};
}

export async function setSiteOverrides(overrides: SiteOverrides): Promise<void> {
  await chrome.storage.sync.set({ [SITE_OVERRIDES_STORAGE_KEY]: overrides });
}

/**
 * Resolves the site-specific selectors for a tab's URL, for the popup to
 * pass into extraction. A missing or unparseable URL (e.g. a restricted page
 * that never reaches this point anyway) resolves to no overrides, never a
 * throw, and never even reads storage. `loadOverrides` defaults to the real
 * getSiteOverrides; tests inject a mock to prove the fallback branches never
 * call it.
 */
export async function siteSelectorsForUrl(
  url: string | undefined,
  loadOverrides: () => Promise<SiteOverrides> = getSiteOverrides,
): Promise<string[]> {
  if (!url) return [];
  let hostname: string;
  try {
    hostname = new URL(url).hostname;
  } catch {
    return [];
  }
  const overrides = await loadOverrides();
  return getSiteSelectorsForHostname(overrides, hostname);
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- src/tests/site-overrides-storage.test.ts`
Expected: PASS, both tests green — and this time genuinely, not vacuously (there is no code path here for it to pass by accident: `loadOverrides` is a distinct parameter now, so `.not.toHaveBeenCalled()` reflects real behavior).

- [ ] **Step 5: Full suite + typecheck**

Run: `npm test && npm run typecheck`
Expected: all tests pass, typecheck clean.

- [ ] **Step 6: Commit**

```bash
git add src/utils/site-overrides.ts src/tests/site-overrides-storage.test.ts
git commit -m "Add chrome.storage.sync I/O for site overrides (P2-1)"
```

---

## Task 4: Extraction pipeline integration

**Files:**
- Modify: `src/content/extract.ts`
- Modify: `src/popup/hooks/useExtraction.ts`
- Modify: `src/popup/Popup.tsx`
- Modify: `src/tests/extraction-pipeline.test.ts`

**Interfaces:**
- Consumes: `siteSelectorsForUrl` (Task 3, `@/utils/site-overrides`).
- Produces: `extractPage(mode?: CaptureMode, siteSelectors?: string[]): ExtractionResult` (content script global); `runInjection`/`extractFromTab`/`useExtraction().extract` all gain an optional `siteSelectors: string[] = []` parameter, threaded straight through.

- [ ] **Step 1: Write the failing test**

In `src/tests/extraction-pipeline.test.ts`, add this `describe` block at the end of the file:

```ts
describe('per-site extraction overrides (P2-1)', () => {
  it('removes elements matching a site-specific selector alongside the built-in noise selectors', async () => {
    document.title = 'Variables';
    document.body.innerHTML = `<article>
      <h1>Variables</h1>
      ${filler}
      <div class="custom-promo">STRIP-ME this should be removed by the site override.</div>
      ${filler}
    </article>`;
    await import('@/content/extract');
    const fn = (
      window as unknown as {
        __pageToMarkdownExtract?: (
          mode?: 'whole-page' | 'selection',
          siteSelectors?: string[],
        ) => ExtractionResult;
      }
    ).__pageToMarkdownExtract!;
    const result = fn('whole-page', ['.custom-promo']);
    expect(result.ok).toBe(true);
    const md = convertToMarkdown(result as ExtractionSuccess, {
      ...DEFAULT_SETTINGS,
      includeMetadata: false,
      includeToc: false,
    });
    expect(md).not.toContain('STRIP-ME');
  });

  it('REGRESSION GUARD: no siteSelectors argument produces byte-identical output to before', async () => {
    document.title = 'Variables';
    document.body.innerHTML = `<article><h1>Variables</h1>${filler}</article>`;
    await import('@/content/extract');
    const fn = (
      window as unknown as {
        __pageToMarkdownExtract?: (
          mode?: 'whole-page' | 'selection',
          siteSelectors?: string[],
        ) => ExtractionResult;
      }
    ).__pageToMarkdownExtract!;
    // extractPage clones the document before Readability touches it, so
    // calling fn() twice against the same untouched document.body is safe.
    expect(fn('whole-page', [])).toEqual(fn());
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- src/tests/extraction-pipeline.test.ts`
Expected: FAIL on the first new test — `.custom-promo` element is NOT removed (since `extractPage` doesn't accept a second argument yet, `STRIP-ME` is still present in the output). The regression-guard test should already pass (both calls currently ignore any second argument identically) — that's fine, it exists to catch a future regression, not to be RED right now.

- [ ] **Step 3: Extend `extractPage` in `src/content/extract.ts`**

Change the function signature and the noise-removal loop:

```ts
function extractPage(mode: CaptureMode = 'whole-page', siteSelectors: string[] = []): ExtractionResult {
  if (mode === 'selection') return extractSelection();

  // ... (the document.cloneNode and aside-rewrite block above the loop is unchanged) ...

  for (const selector of [...NOISE_SELECTORS, ...siteSelectors]) {
    try {
      clone.querySelectorAll(selector).forEach((el) => el.remove());
    } catch {
      // An exotic selector failure must not abort extraction.
    }
  }

  // ... (the Readability.parse() block below is unchanged) ...
}
```

Update the exposed bridge function's type at the bottom of the file:

```ts
declare global {
  interface Window {
    __pageToMarkdownExtract?: (mode?: CaptureMode, siteSelectors?: string[]) => ExtractionResult;
  }
}
window.__pageToMarkdownExtract = extractPage;
```

- [ ] **Step 4: Thread `siteSelectors` through `src/popup/hooks/useExtraction.ts`**

Change `runInjection`:

```ts
async function runInjection(
  tabId: number,
  mode: CaptureMode = 'whole-page',
  siteSelectors: string[] = [],
): Promise<ExtractionResult | null> {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content/extract.js'],
  });
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (m: CaptureMode, s: string[]) => window.__pageToMarkdownExtract?.(m, s) ?? null,
    args: [mode, siteSelectors],
  });
  return (result?.result as ExtractionResult | null) ?? null;
}
```

`captureSelectionFromTab` is unchanged — it calls `runInjection(tabId, 'selection')`, which defaults `siteSelectors` to `[]`; `extractPage` short-circuits to `extractSelection()` before that array is ever used, so this is inert by construction.

Change `extractFromTab`:

```ts
export async function extractFromTab(
  tabId: number,
  siteSelectors: string[] = [],
): Promise<ExtractionOutcome> {
  let result: ExtractionResult | null;
  try {
    result = await runInjection(tabId, 'whole-page', siteSelectors);
  } catch (err) {
    console.error('Injection failed', err);
    return { status: 'injection-failed' };
  }

  if (result?.ok && result.textLength < THIN_CONTENT_CHARS) {
    await sleep(RETRY_DELAY_MS);
    try {
      const retry = await runInjection(tabId, 'whole-page', siteSelectors);
      if (retry?.ok && retry.textLength > result.textLength) result = retry;
    } catch (err) {
      console.error('Retry injection failed', err);
    }
  }

  if (!result || !result.ok) return { status: 'no-content' };
  return { status: 'ok', payload: result, thin: result.textLength < THIN_CONTENT_CHARS };
}
```

Change `useExtraction`'s `extract` callback:

```ts
export function useExtraction(tabId: number | undefined) {
  const [loading, setLoading] = useState(false);

  const extract = useCallback(
    async (siteSelectors: string[] = []): Promise<ExtractionOutcome> => {
      if (tabId === undefined) return { status: 'injection-failed' };
      setLoading(true);
      try {
        return await extractFromTab(tabId, siteSelectors);
      } finally {
        setLoading(false);
      }
    },
    [tabId],
  );

  const captureSelection = useCallback(async (): Promise<ExtractionResult> => {
    if (tabId === undefined) throw new Error('No active tab');
    setLoading(true);
    try {
      return await captureSelectionFromTab(tabId);
    } finally {
      setLoading(false);
    }
  }, [tabId]);

  return { extract, captureSelection, loading };
}
```

- [ ] **Step 5: Wire the hostname lookup into `src/popup/Popup.tsx`**

Add the import:

```ts
import { siteSelectorsForUrl } from '@/utils/site-overrides';
```

Change the `generate` callback:

```ts
const generate = useCallback(async () => {
  const siteSelectors = await siteSelectorsForUrl(tab?.url);
  const outcome = await extract(siteSelectors);

  if (outcome.status === 'injection-failed') {
    toast.error('Could not access page');
    return;
  }
  if (outcome.status === 'no-content') {
    setView({ kind: 'no-content' });
    return;
  }

  try {
    const markdown = convertToMarkdown(outcome.payload, settings);
    setPayload(outcome.payload);
    setCaptureMode('whole-page');
    setView({ kind: 'ready', markdown, title: outcome.payload.title, thin: outcome.thin });
  } catch (err) {
    console.error('Markdown generation failed', err);
    toast.error('Markdown generation failed');
  }
}, [extract, settings, tab?.url]);
```

(Only the first line and the dependency array changed — everything else in `generate` is unchanged.)

- [ ] **Step 6: Run the test to verify it passes**

Run: `npm test -- src/tests/extraction-pipeline.test.ts`
Expected: PASS, both new tests green, all pre-existing tests in this file still green.

- [ ] **Step 7: Full suite + typecheck**

Run: `npm test && npm run typecheck`
Expected: all tests pass (125 pre-existing + the new ones), typecheck clean.

- [ ] **Step 8: Commit**

```bash
git add src/content/extract.ts src/popup/hooks/useExtraction.ts src/popup/Popup.tsx src/tests/extraction-pipeline.test.ts
git commit -m "Thread per-site selectors through the extraction pipeline (P2-1)"
```

---

## Task 5: `HostnameCard` presentational component

**Files:**
- Create: `src/popup/components/ui/input.tsx`
- Create: `src/options/components/HostnameCard.tsx`
- Test: `src/tests/hostname-card.test.tsx`

**Interfaces:**
- Consumes: `Button` (`@/popup/components/ui/button`), `Card`/`CardContent` (`@/popup/components/ui/card`), `Textarea` (`@/popup/components/ui/textarea`), new `Input` (`@/popup/components/ui/input`).
- Produces: `HostnameCard(props: { hostname: string; selectorsText: string; errors: string[]; onHostnameChange: (value: string) => void; onSelectorsChange: (value: string) => void; onRemove: () => void }): JSX.Element`.

No shared UI primitive for a single-line text input exists yet (only `Textarea` does); this task adds one, mirroring `Textarea`'s exact pattern. It stays in the existing `src/popup/components/ui/` folder rather than a new shared location — the options page importing directly from there is a deliberate choice to avoid touching every existing import path across the popup for no behavioral benefit.

- [ ] **Step 1: Write the failing tests**

Create `src/tests/hostname-card.test.tsx`:

```tsx
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { HostnameCard } from '@/options/components/HostnameCard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(ui: ReactElement): void {
  act(() => {
    root.render(ui);
  });
}

const noop = () => {};

describe('HostnameCard (P2-1)', () => {
  it('renders the given hostname and selectors values', () => {
    render(
      <HostnameCard
        hostname="example.com"
        selectorsText=".ad-banner"
        errors={[]}
        onHostnameChange={noop}
        onSelectorsChange={noop}
        onRemove={noop}
      />,
    );
    const hostnameInput = container.querySelector('input') as HTMLInputElement;
    const selectorsTextarea = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(hostnameInput.value).toBe('example.com');
    expect(selectorsTextarea.value).toBe('.ad-banner');
  });

  it('shows inline error messages when given errors', () => {
    render(
      <HostnameCard
        hostname="https://example.com"
        selectorsText=""
        errors={['"https://example.com" is not a valid hostname (no https://, paths, or ports).']}
        onHostnameChange={noop}
        onSelectorsChange={noop}
        onRemove={noop}
      />,
    );
    expect(container.textContent).toContain('is not a valid hostname');
  });

  it('renders no error list when errors is empty', () => {
    render(
      <HostnameCard
        hostname="example.com"
        selectorsText=""
        errors={[]}
        onHostnameChange={noop}
        onSelectorsChange={noop}
        onRemove={noop}
      />,
    );
    expect(container.querySelector('ul')).toBeNull();
  });

  it('dispatches onHostnameChange, onSelectorsChange, and onRemove', () => {
    const onHostnameChange = vi.fn();
    const onSelectorsChange = vi.fn();
    const onRemove = vi.fn();
    render(
      <HostnameCard
        hostname="example.com"
        selectorsText=".ad-banner"
        errors={[]}
        onHostnameChange={onHostnameChange}
        onSelectorsChange={onSelectorsChange}
        onRemove={onRemove}
      />,
    );
    const hostnameInput = container.querySelector('input') as HTMLInputElement;
    const selectorsTextarea = container.querySelector('textarea') as HTMLTextAreaElement;
    const removeButton = container.querySelector('button') as HTMLButtonElement;

    act(() => {
      hostnameInput.value = 'other.com';
      hostnameInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onHostnameChange).toHaveBeenCalledWith('other.com');

    act(() => {
      selectorsTextarea.value = '.new-selector';
      selectorsTextarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onSelectorsChange).toHaveBeenCalledWith('.new-selector');

    act(() => {
      removeButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onRemove).toHaveBeenCalledOnce();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- src/tests/hostname-card.test.tsx`
Expected: FAIL — `Cannot find module '@/options/components/HostnameCard'`.

- [ ] **Step 3: Create the `Input` primitive**

Create `src/popup/components/ui/input.tsx` (mirrors `textarea.tsx` exactly, adapted for `<input>`):

```tsx
import * as React from 'react';
import { cn } from '@/lib/utils';

const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => (
    <input
      type={type}
      className={cn(
        'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      ref={ref}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

export { Input };
```

- [ ] **Step 4: Create `HostnameCard`**

Create `src/options/components/HostnameCard.tsx`:

```tsx
import { Trash2 } from 'lucide-react';
import { Button } from '@/popup/components/ui/button';
import { Card, CardContent } from '@/popup/components/ui/card';
import { Input } from '@/popup/components/ui/input';
import { Textarea } from '@/popup/components/ui/textarea';

interface HostnameCardProps {
  hostname: string;
  selectorsText: string;
  errors: string[];
  onHostnameChange: (value: string) => void;
  onSelectorsChange: (value: string) => void;
  onRemove: () => void;
}

/**
 * Presentational only (P2-1) — renders one hostname/selectors pair and
 * dispatches to the handlers the options page supplies. All validation
 * decisions live in validateOverrideCards; this component just displays
 * whatever errors it's given.
 */
export function HostnameCard({
  hostname,
  selectorsText,
  errors,
  onHostnameChange,
  onSelectorsChange,
  onRemove,
}: HostnameCardProps) {
  return (
    <Card>
      <CardContent className="space-y-2 p-4">
        <div className="flex items-center gap-2">
          <Input
            value={hostname}
            onChange={(e) => onHostnameChange(e.target.value)}
            placeholder="example.com"
            aria-label="Hostname"
          />
          <Button variant="ghost" size="icon" onClick={onRemove} aria-label="Remove hostname">
            <Trash2 aria-hidden />
          </Button>
        </div>
        <Textarea
          value={selectorsText}
          onChange={(e) => onSelectorsChange(e.target.value)}
          placeholder={'.ad-banner\naside.related'}
          rows={4}
          aria-label="Selectors"
        />
        {errors.length > 0 && (
          <ul className="space-y-0.5 text-xs text-destructive">
            {errors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm test -- src/tests/hostname-card.test.tsx`
Expected: PASS. If the dispatch test fails specifically on the `input` events not triggering React's `onChange`, this is a known jsdom/React interaction gotcha — the fix is to set the value via the native property setter before dispatching: replace the two `act(() => { el.value = x; el.dispatchEvent(...) })` blocks with `act(() => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(hostnameInput, 'other.com'); hostnameInput.dispatchEvent(new Event('input', { bubbles: true })); })` (and the `HTMLTextAreaElement.prototype` equivalent for the textarea). Only apply this fallback if the simpler form actually fails — confirm via Step 2 of this task's RED run reasoning; don't add it preemptively.

- [ ] **Step 6: Full suite + typecheck**

Run: `npm test && npm run typecheck`
Expected: all tests pass, typecheck clean.

- [ ] **Step 7: Commit**

```bash
git add src/popup/components/ui/input.tsx src/options/components/HostnameCard.tsx src/tests/hostname-card.test.tsx
git commit -m "Add Input primitive and HostnameCard component (P2-1)"
```

---

## Task 6: Options page integration

**Files:**
- Create: `src/theme.css` (extracted from `src/index.css`)
- Modify: `src/index.css`
- Create: `src/options/options.css`
- Create: `src/options/index.html`
- Create: `src/options/main.tsx`
- Create: `src/options/OptionsApp.tsx`
- Modify: `manifest.config.ts`
- Modify: `src/tests/manifest.test.ts`
- Modify: `src/popup/Popup.tsx`
- Modify: `README.md`

**Interfaces:**
- Consumes: `overridesToCards`, `validateOverrideCards`, `OverrideCardInput` (Task 2); `getSiteOverrides`, `setSiteOverrides` (Task 3); `HostnameCard` (Task 5).
- Produces: `OptionsApp(): JSX.Element` — the top-level options page component. Not unit tested, matching this repo's existing precedent that `Popup.tsx` (the equivalent top-level orchestrating page) has no dedicated test; its logic is either pure functions tested elsewhere (Tasks 1–2) or presentational components tested elsewhere (Task 5).

### Why the CSS is being touched

`src/index.css` (imported by `src/popup/main.tsx`) sets `body { width: 420px; }` — correct for the popup, but if the options page imported this file directly its whole-tab layout would be pinned to a 420px-wide popup width, breaking it. Rather than duplicate the `:root` CSS custom properties block (all the `--primary`, `--destructive`, etc. tokens every `ui/` component depends on), this task extracts them into a shared `src/theme.css` that both `src/index.css` and the new `src/options/options.css` import — DRY, and it's a small, low-risk, directly-in-scope change (the options page's styling is exactly what this task is building).

- [ ] **Step 1: Extract the shared theme**

Create `src/theme.css`:

```css
@layer base {
  :root {
    --background: 0 0% 100%;
    --foreground: 240 10% 3.9%;
    --card: 0 0% 100%;
    --card-foreground: 240 10% 3.9%;
    --primary: 243 75% 59%;
    --primary-foreground: 0 0% 98%;
    --secondary: 240 4.8% 95.9%;
    --secondary-foreground: 240 5.9% 10%;
    --muted: 240 4.8% 95.9%;
    --muted-foreground: 240 3.8% 46.1%;
    --accent: 240 4.8% 95.9%;
    --accent-foreground: 240 5.9% 10%;
    --destructive: 0 84.2% 60.2%;
    --destructive-foreground: 0 0% 98%;
    --border: 240 5.9% 90%;
    --input: 240 5.9% 90%;
    --ring: 243 75% 59%;
    --radius: 0.5rem;
  }

  * {
    @apply border-border;
  }
}
```

- [ ] **Step 2: Update `src/index.css` to import it**

Replace the `@import 'highlight.js/styles/github.css';` line and the `@layer base { :root { ... } * { @apply border-border; } ... }` block's `:root`/`*` portion. The file's new top:

```css
@import 'highlight.js/styles/github.css';
@import './theme.css';

@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  body {
    @apply bg-background text-foreground antialiased;
    width: 420px;
  }
}
```

Everything from `/* Readable typography for the rendered Markdown preview pane. */` onward (the `.markdown-preview` rules) is unchanged — only the `:root {...}` variable block and the standalone `* { @apply border-border; }` rule are removed from this file (they now live in `theme.css`).

- [ ] **Step 3: Create the options page's own stylesheet**

Create `src/options/options.css`:

```css
@import '../theme.css';

@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  body {
    @apply bg-background text-foreground antialiased;
  }
}
```

- [ ] **Step 4: Verify the popup still builds and looks right**

Run: `npm run build`
Expected: builds cleanly. Load the unpacked `dist/` in Chrome and open the popup — it must look pixel-identical to before this task (same 420px width, same colors). This is a manual check because Vitest doesn't render real CSS; a broken import here wouldn't fail any automated test.

- [ ] **Step 5: Create the options page HTML entry**

Create `src/options/index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Page to Markdown — Site Overrides</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="./main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 6: Create the options page's React root**

Create `src/options/main.tsx`:

```tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import { Toaster } from 'sonner';
import { OptionsApp } from '@/options/OptionsApp';
import '@/options/options.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <OptionsApp />
    <Toaster position="bottom-center" richColors closeButton={false} />
  </React.StrictMode>,
);
```

- [ ] **Step 7: Create `OptionsApp`**

Create `src/options/OptionsApp.tsx`:

```tsx
import { useCallback, useEffect, useState } from 'react';
import { Plus, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/popup/components/ui/button';
import { HostnameCard } from '@/options/components/HostnameCard';
import { getSiteOverrides, setSiteOverrides } from '@/utils/site-overrides';
import {
  overridesToCards,
  validateOverrideCards,
  type OverrideCardInput,
} from '@/options/site-overrides-logic';

export function OptionsApp() {
  const [cards, setCards] = useState<OverrideCardInput[]>([]);
  const [errors, setErrors] = useState<Map<string, string[]>>(new Map());
  const [quotaError, setQuotaError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    getSiteOverrides()
      .then((overrides) => setCards(overridesToCards(overrides)))
      .catch((err) => console.error('Failed to load site overrides', err))
      .finally(() => setLoaded(true));
  }, []);

  const addCard = useCallback(() => {
    setCards((prev) => [...prev, { id: crypto.randomUUID(), hostname: '', selectorsText: '' }]);
  }, []);

  const updateCard = useCallback((id: string, patch: Partial<OverrideCardInput>) => {
    setCards((prev) => prev.map((card) => (card.id === id ? { ...card, ...patch } : card)));
  }, []);

  const removeCard = useCallback((id: string) => {
    setCards((prev) => prev.filter((card) => card.id !== id));
  }, []);

  const save = useCallback(async () => {
    const result = validateOverrideCards(cards, chrome.storage.sync.QUOTA_BYTES_PER_ITEM);
    if (!result.ok) {
      setErrors(result.cardErrors);
      setQuotaError(result.quotaError);
      if (result.quotaError) toast.error(result.quotaError);
      return;
    }
    setErrors(new Map());
    setQuotaError(null);
    try {
      await setSiteOverrides(result.overrides);
      toast.success('Site overrides saved');
    } catch (err) {
      console.error('Failed to save site overrides', err);
      toast.error('Failed to save site overrides');
    }
  }, [cards]);

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-6">
      <header>
        <h1 className="text-lg font-semibold">Per-site extraction overrides</h1>
        <p className="text-sm text-muted-foreground">
          Add CSS selectors to remove from a specific site before converting it, on top of the
          built-in noise removal.
        </p>
      </header>

      {quotaError && <p className="text-sm text-destructive">{quotaError}</p>}

      <div className="space-y-3">
        {loaded &&
          cards.map((card) => (
            <HostnameCard
              key={card.id}
              hostname={card.hostname}
              selectorsText={card.selectorsText}
              errors={errors.get(card.id) ?? []}
              onHostnameChange={(value) => updateCard(card.id, { hostname: value })}
              onSelectorsChange={(value) => updateCard(card.id, { selectorsText: value })}
              onRemove={() => removeCard(card.id)}
            />
          ))}
      </div>

      <div className="flex gap-2">
        <Button variant="secondary" onClick={addCard}>
          <Plus aria-hidden />
          Add hostname
        </Button>
        <Button onClick={save}>
          <Save aria-hidden />
          Save
        </Button>
      </div>
    </main>
  );
}
```

- [ ] **Step 8: Write the failing manifest test**

In `src/tests/manifest.test.ts`, extend the `ManifestShape` type:

```ts
type ManifestShape = {
  permissions?: string[];
  background?: { service_worker?: string; type?: string };
  commands?: Record<
    string,
    { suggested_key?: { default?: string; mac?: string }; description?: string }
  >;
  options_ui?: { page?: string; open_in_tab?: boolean };
};
```

Add a new `it` inside the existing `describe('manifest surface ...')` block, right after the `commands` test:

```ts
  it('declares the options page as a full tab, with no new permission (P2-1)', () => {
    expect(m.options_ui).toEqual({ page: 'src/options/index.html', open_in_tab: true });
    expect(m.permissions?.slice().sort()).toEqual(
      ['activeTab', 'contextMenus', 'downloads', 'scripting', 'storage'].sort(),
    );
  });
```

- [ ] **Step 9: Run the test to verify it fails**

Run: `npm test -- src/tests/manifest.test.ts`
Expected: FAIL — `m.options_ui` is `undefined`, doesn't equal the expected object.

- [ ] **Step 10: Add the manifest entry**

In `manifest.config.ts`, add after the `background` block and before `commands`:

```ts
  options_ui: {
    page: 'src/options/index.html',
    open_in_tab: true,
  },
```

Update the top-of-file comment to mention it:

```ts
// "storage" is included (beyond the minimal activeTab/scripting/downloads set)
// solely to persist the six settings toggles and the site-overrides map via
// chrome.storage.sync.
// "contextMenus" (#19) registers the single "Convert selection to Markdown"
// right-click item; it grants no page access. The background service worker
// exists ONLY because context-menu registration requires one — it holds no
// state and does nothing else.
// options_ui (P2-1) adds the per-site-overrides settings page. It requires
// no permission of its own.
```

- [ ] **Step 11: Run the test to verify it passes**

Run: `npm test -- src/tests/manifest.test.ts`
Expected: PASS.

- [ ] **Step 12: Add the discoverability link in the popup**

In `src/popup/Popup.tsx`, inside the Settings `<CardContent>` block, change:

```tsx
            <CardContent>
              {loaded && <SettingsPanel settings={settings} onChange={handleSettingChange} />}
            </CardContent>
```

to:

```tsx
            <CardContent>
              {loaded && <SettingsPanel settings={settings} onChange={handleSettingChange} />}
              <button
                type="button"
                onClick={() => chrome.runtime.openOptionsPage()}
                className="mt-3 text-xs text-primary underline-offset-2 hover:underline"
              >
                Manage per-site overrides →
              </button>
            </CardContent>
```

- [ ] **Step 13: Full suite, typecheck, and build**

Run: `npm test && npm run typecheck && npm run build`
Expected: all tests pass, typecheck clean, build succeeds.

Then inspect the build output as a manual sanity check — **this is not a re-run of the automated manifest test**. `src/tests/manifest.test.ts` (Steps 8–11 above) asserts only against the *source* `manifest.config.ts` object; it never touches `dist/`, and it stays that way. This step is purely about confirming the build tool's actual on-disk behavior, which the automated test cannot see:

Run: `cat dist/manifest.json` (or open it in an editor)
Expected: `options_ui` is present with `open_in_tab: true` and some `page` value. **Do not assume the `page` path stays literally `"src/options/index.html"`** — whatever path CRXJS actually emits there, treat it as the ground truth, not an assumption to confirm. Take that exact path and verify a file exists on disk at `dist/<that path>`.

- [ ] **Step 14: Manual verification in Chrome**

Load the unpacked `dist/` folder, right-click the extension icon → Options (or use the new "Manage per-site overrides →" link in the popup). Confirm: the page opens in a full tab; "Add hostname" appends a card; typing `https://example.com` into a hostname field and clicking Save shows an inline error and does not close/reset the page; fixing it to `example.com` with a selector like `.test` and clicking Save shows a success toast; reopening the options page shows the saved entry restored.

- [ ] **Step 15: Update README**

In `README.md`, add a new bullet to the Features list (after "Six toggles..."):

```markdown
- **Per-site extraction overrides** — an options page (right-click the icon → Options, or the "Manage per-site overrides →" link in the popup) where you map a hostname to extra CSS selectors removed before Readability runs, on top of the built-in noise stripping. Exact hostname match only; validated and quota-guarded at save time.
```

In the Permissions section, add a row noting the new manifest surface without a new permission (after the `contextMenus` row, before the "no host permissions" paragraph):

```markdown
| _(no permission)_ | The `options_ui` manifest entry adds a settings page for per-site overrides. Options pages require no permission of their own. |
```

- [ ] **Step 16: Commit**

```bash
git add src/theme.css src/index.css src/options/options.css src/options/index.html src/options/main.tsx src/options/OptionsApp.tsx manifest.config.ts src/tests/manifest.test.ts src/popup/Popup.tsx README.md
git commit -m "Add per-site extraction overrides options page (P2-1)"
```

---

## Final verification (after all 6 tasks)

- [ ] Run: `npm test && npm run typecheck && npm run build`
- [ ] Expected: full suite green, typecheck clean, build succeeds, `dist/manifest.json` contains `options_ui` with no new permission, `dist/manifest.json`'s `permissions` array is unchanged from before this feature (`activeTab`, `scripting`, `downloads`, `storage`, `contextMenus`).
- [ ] Manual smoke test (same as Task 6 Step 14) on a real article page: set a per-site override for that page's hostname, convert the page, confirm the overridden element is actually gone from the output; then remove the override and confirm the page converts identically to before this feature existed.
