import { describe, expect, it } from 'vitest';
import { OBSIDIAN_PRESET, OBSIDIAN_PRESET_KEYS, withObsidianPreset } from '@/utils/obsidian';
import { slugifyTitle } from '@/utils/filename';
import { DEFAULT_SETTINGS, type Settings } from '@/types';

const settings = (overrides: Partial<Settings> = {}): Settings => ({
  ...DEFAULT_SETTINGS,
  ...overrides,
});

describe('withObsidianPreset (P3-2)', () => {
  it('returns the settings untouched while the preset is off', () => {
    const stored = settings({ includeMetadata: false, downloadImages: false });
    expect(withObsidianPreset(stored)).toBe(stored);
  });

  it('pins metadata and the image/assets knobs while the preset is on', () => {
    const resolved = withObsidianPreset(
      settings({
        obsidianPreset: true,
        includeMetadata: false,
        preserveImages: false,
        downloadImages: false,
      }),
    );
    expect(resolved.includeMetadata).toBe(true);
    expect(resolved.preserveImages).toBe(true);
    expect(resolved.downloadImages).toBe(true);
  });

  it('leaves knobs the preset does not claim to the user', () => {
    const resolved = withObsidianPreset(
      settings({ obsidianPreset: true, includeToc: false, preserveLinks: false, autoGenerate: false }),
    );
    expect(resolved.includeToc).toBe(false);
    expect(resolved.preserveLinks).toBe(false);
    expect(resolved.autoGenerate).toBe(false);
  });

  it('does not overwrite what was stored, so switching the preset off restores it', () => {
    const stored = settings({ obsidianPreset: true, includeMetadata: false, downloadImages: false });
    withObsidianPreset(stored);
    expect(stored.includeMetadata).toBe(false);
    expect(stored.downloadImages).toBe(false);
    expect(withObsidianPreset({ ...stored, obsidianPreset: false }).downloadImages).toBe(false);
  });

  it('REGRESSION GUARD: pins exactly these three knobs', () => {
    // The preset is deliberately small — callouts and the assets/ layout are
    // already Obsidian-compatible, so there is nothing to flip for them.
    expect(OBSIDIAN_PRESET_KEYS.slice().sort()).toEqual([
      'downloadImages',
      'includeMetadata',
      'preserveImages',
    ]);
    expect(Object.values(OBSIDIAN_PRESET).every((v) => v === true)).toBe(true);
  });
});

describe('wikilink-safe slugs (P3-2)', () => {
  it('strips the characters that break an Obsidian wikilink', () => {
    expect(slugifyTitle('C# Basics')).toBe('c-basics');
    expect(slugifyTitle('Notes [draft]')).toBe('notes-draft');
    expect(slugifyTitle('Caret^Notation')).toBe('caretnotation');
  });

  it('still strips the filesystem-illegal set and keeps ordinary titles intact', () => {
    expect(slugifyTitle('a/b:c*d?e')).toBe('abcde');
    expect(slugifyTitle('Understanding JavaScript Closures')).toBe(
      'understanding-javascript-closures',
    );
  });

  it('falls back when a title is nothing but stripped characters', () => {
    expect(slugifyTitle('[]#^')).toBe('page-export');
  });
});
