import { describe, expect, it } from 'vitest';
import { detectLanguage, languageFromClass, normalizeLanguage } from '@/code/language-detector';

describe('languageFromClass', () => {
  it('maps language- prefixed hints', () => {
    expect(languageFromClass('language-js')).toBe('javascript');
    expect(languageFromClass('language-python')).toBe('python');
  });

  it('maps lang- prefixed hints', () => {
    expect(languageFromClass('lang-ts highlighted')).toBe('typescript');
  });

  it('maps hljs- prefixed language hints', () => {
    expect(languageFromClass('hljs-typescript')).toBe('typescript');
  });

  it('ignores hljs token classes that are not languages', () => {
    expect(languageFromClass('hljs-keyword')).toBeNull();
  });

  it('returns null when there is no hint', () => {
    expect(languageFromClass('highlight source')).toBeNull();
    expect(languageFromClass(null)).toBeNull();
    expect(languageFromClass(undefined)).toBeNull();
  });

  it('normalizes common aliases', () => {
    expect(normalizeLanguage('py')).toBe('python');
    expect(normalizeLanguage('golang')).toBe('go');
    expect(normalizeLanguage('yml')).toBe('yaml');
    expect(normalizeLanguage('C++')).toBe('cpp');
  });
});

describe('detectLanguage', () => {
  it('detects obvious python', () => {
    const code = 'def greet(name):\n    print(f"hello {name}")\n\nif __name__ == "__main__":\n    greet("world")';
    expect(detectLanguage(code)).toBe('python');
  });

  it('returns null for low-confidence snippets', () => {
    expect(detectLanguage('hello world')).toBeNull();
  });

  it('returns null for empty input', () => {
    expect(detectLanguage('   ')).toBeNull();
  });
});
