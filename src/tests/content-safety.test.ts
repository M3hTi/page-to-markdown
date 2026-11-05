import { describe, expect, it } from 'vitest';
import { MAX_REMOVED_TEXT_SHARE, removedTextShare, textLength } from '@/content/safety';

function doc(body: string): Document {
  return new DOMParser().parseFromString(`<!doctype html><html><body>${body}</body></html>`, 'text/html');
}

describe('removedTextShare (§5a)', () => {
  it('is the share of body text inside the matches', () => {
    const d = doc('<p class="x">aa</p><p>bbbbbb</p>');
    expect(removedTextShare(d, '.x')).toBeCloseTo(2 / 8); // body text is "aabbbbbb"
  });

  it('counts nested matches once (outermost only)', () => {
    const d = doc('<div class="x">aaaa<div class="x">bbbb</div></div><p>cccccccc</p>');
    expect(removedTextShare(d, '.x')).toBeCloseTo(8 / 16);
  });

  it('is 1 for body and html themselves', () => {
    const d = doc('<p>text</p>');
    expect(removedTextShare(d, 'body')).toBe(1);
    expect(removedTextShare(d, 'html')).toBe(1);
  });

  it('is 0 for no match, an invalid selector (no throw), and an empty page', () => {
    expect(removedTextShare(doc('<p>text</p>'), '.missing')).toBe(0);
    expect(removedTextShare(doc('<p>text</p>'), 'div[')).toBe(0);
    expect(removedTextShare(doc(''), 'p')).toBe(0);
  });

  it('measures against an explicit baseline when given one', () => {
    const d = doc('<p class="x">aaaa</p>');
    expect(removedTextShare(d, '.x', 8)).toBe(0.5);
  });

  it('collapses whitespace when measuring text', () => {
    expect(textLength(doc('<p>  a \n\n b  </p>').body)).toBe(3);
  });

  it('uses a 50% limit', () => {
    expect(MAX_REMOVED_TEXT_SHARE).toBe(0.5);
  });
});
