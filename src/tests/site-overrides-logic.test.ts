import { describe, expect, it } from 'vitest';
import { withSelectorAdded, withSelectorRemoved } from '@/options/site-overrides-logic';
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

  it('accepts a selector containing "::" inside a quoted attribute value (not a pseudo-element)', () => {
    expect(isValidSelector('[data-foo="a::b"]')).toBe(true);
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

// Picker build step 3 (spec §6 "Pure merge"): the picker adds ONE selector for
// ONE host without going through the options page's card editor.
describe('withSelectorAdded (picker step 3)', () => {
  const QUOTA = 8192;

  it('adds a new host', () => {
    const before = { 'a.com': ['.x'] };
    expect(withSelectorAdded(before, 'news.example.org', 'aside.related', QUOTA)).toEqual({
      ok: true,
      overrides: { 'a.com': ['.x'], 'news.example.org': ['aside.related'] },
    });
    expect(before).toEqual({ 'a.com': ['.x'] }); // input untouched
  });

  it('appends to an existing host, keeping order', () => {
    const before = { 'a.com': ['.x'] };
    expect(withSelectorAdded(before, 'a.com', '.y', QUOTA)).toEqual({
      ok: true,
      overrides: { 'a.com': ['.x', '.y'] },
    });
    expect(before['a.com']).toEqual(['.x']); // the list is not mutated either
  });

  it('rejects a selector the host already has', () => {
    expect(withSelectorAdded({ 'a.com': ['.x'] }, 'a.com', '.x', QUOTA)).toEqual({
      ok: false,
      reason: 'duplicate',
    });
  });

  it.each(['', 'https://a.com', 'a.com/path', 'a.com:8080', 'A.com', ' a.com'])(
    'rejects the invalid host %j',
    (host) => {
      expect(withSelectorAdded({}, host, '.x', QUOTA)).toEqual({ ok: false, reason: 'invalid' });
    },
  );

  it.each(['', 'div[', 'p::before', '..x'])('rejects the invalid selector %j', (selector) => {
    expect(withSelectorAdded({}, 'a.com', selector, QUOTA)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('rejects an add that would exceed the quota, and accepts one that fits exactly', () => {
    const before = { 'a.com': ['.x'] };
    const fits = overridesByteSize({ 'a.com': ['.x', '.y'] });
    expect(withSelectorAdded(before, 'a.com', '.y', fits - 1)).toEqual({ ok: false, reason: 'quota' });
    expect(withSelectorAdded(before, 'a.com', '.y', fits).ok).toBe(true);
  });
});

describe('withSelectorRemoved (picker step 3)', () => {
  it('removes one selector and keeps the rest', () => {
    const before = { 'a.com': ['.x', '.y'], 'b.com': ['.z'] };
    expect(withSelectorRemoved(before, 'a.com', '.x')).toEqual({ 'a.com': ['.y'], 'b.com': ['.z'] });
    expect(before).toEqual({ 'a.com': ['.x', '.y'], 'b.com': ['.z'] }); // input untouched
  });

  it('drops the host key when its last selector goes', () => {
    const after = withSelectorRemoved({ 'a.com': ['.x'], 'b.com': ['.z'] }, 'a.com', '.x');
    expect(after).toEqual({ 'b.com': ['.z'] });
    expect('a.com' in after).toBe(false);
  });

  it('returns the same map when there is nothing to remove', () => {
    const before = { 'a.com': ['.x'] };
    expect(withSelectorRemoved(before, 'a.com', '.missing')).toBe(before);
    expect(withSelectorRemoved(before, 'missing.com', '.x')).toBe(before);
  });
});
