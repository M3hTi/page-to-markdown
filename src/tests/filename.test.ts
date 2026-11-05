import { describe, expect, it } from 'vitest';
import { markdownFilename, slugifyTitle } from '@/utils/filename';

describe('slugifyTitle', () => {
  it('slugifies a normal title', () => {
    expect(slugifyTitle('Understanding JavaScript Closures')).toBe(
      'understanding-javascript-closures',
    );
  });

  it('strips characters illegal on Windows/macOS/Linux', () => {
    expect(slugifyTitle('a<b>c:d"e/f\\g|h?i*j')).toBe('abcdefghij');
  });

  it('strips control characters', () => {
    expect(slugifyTitle('a' + String.fromCharCode(0) + 'b' + String.fromCharCode(31) + 'c')).toBe(
      'abc',
    );
  });

  it('collapses repeated dashes', () => {
    expect(slugifyTitle('foo -- bar --- baz')).toBe('foo-bar-baz');
  });

  it('trims leading/trailing dashes', () => {
    expect(slugifyTitle('- hello -')).toBe('hello');
  });

  it('keeps unicode letters', () => {
    expect(slugifyTitle('Café Récit')).toBe('café-récit');
  });

  it('falls back to page-export for empty titles', () => {
    expect(slugifyTitle('')).toBe('page-export');
    expect(slugifyTitle('???***')).toBe('page-export');
    expect(slugifyTitle('   ')).toBe('page-export');
  });

  it('trims to 80 chars without a trailing dash', () => {
    const long = Array(30).fill('word').join(' ');
    const out = slugifyTitle(long);
    expect(out.length).toBeLessThanOrEqual(80);
    expect(out.endsWith('-')).toBe(false);
  });

  it('markdownFilename appends .md', () => {
    expect(markdownFilename('Hello World')).toBe('hello-world.md');
  });

  // Chrome rejects a download whose path has a component it can't write
  // portably (net::IsSafePortablePathComponent): ~ and Unicode format chars
  // anywhere, dots/whitespace at either end, and Windows device names.
  it('strips ~ and invisible Unicode format characters (ZWNJ, LRM, BOM, ZWSP)', () => {
    expect(slugifyTitle('Hello~World')).toBe('helloworld');
    expect(slugifyTitle('\u200Eabc\u200B\uFEFF')).toBe('abc');
    expect(slugifyTitle('می\u200Cشود')).toBe('میشود');
  });

  it('never starts or ends with a dot', () => {
    expect(slugifyTitle('Version 2.0.')).toBe('version-2.0');
    expect(slugifyTitle('...hidden')).toBe('hidden');
    expect(slugifyTitle('a. . .')).toBe('a');
  });

  it('never produces a Windows device name', () => {
    expect(slugifyTitle('CON')).toBe('_con');
    expect(slugifyTitle('nul')).toBe('_nul');
    expect(slugifyTitle('Aux.Report')).toBe('_aux.report');
    expect(slugifyTitle('Console')).toBe('console');
  });
});
