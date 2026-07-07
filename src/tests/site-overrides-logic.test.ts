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
