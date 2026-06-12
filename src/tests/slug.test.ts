import { describe, expect, it } from 'vitest';
import { githubSlug, SlugDeduper } from '@/utils/slug';

describe('githubSlug', () => {
  it('lowercases and replaces spaces with dashes', () => {
    expect(githubSlug('Understanding JavaScript Closures')).toBe(
      'understanding-javascript-closures',
    );
  });

  it('strips punctuation', () => {
    expect(githubSlug("What's New? (v2.0)!")).toBe('whats-new-v20');
  });

  it('keeps unicode letters', () => {
    expect(githubSlug('Café au Lait')).toBe('café-au-lait');
  });

  it('collapses whitespace runs into a single dash', () => {
    expect(githubSlug('a   b\t c')).toBe('a-b-c');
  });

  it('keeps existing dashes and underscores', () => {
    expect(githubSlug('foo-bar_baz')).toBe('foo-bar_baz');
  });
});

describe('SlugDeduper', () => {
  it('suffixes repeated slugs with -1, -2', () => {
    const d = new SlugDeduper();
    expect(d.next('intro')).toBe('intro');
    expect(d.next('intro')).toBe('intro-1');
    expect(d.next('intro')).toBe('intro-2');
    expect(d.next('other')).toBe('other');
  });
});
