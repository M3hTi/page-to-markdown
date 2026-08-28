import { describe, expect, it } from 'vitest';
import { applyAssetOutcomes, assetBasename } from '@/utils/image-assets';

// chrome.downloads.search reports an OS-native ABSOLUTE path. Only the final
// segment belongs in a relative Markdown link. A first cut of this split on
// forward slashes alone, which is a no-op on Windows: every link came out as
// `assets/C:\Users\...\assets\01-x.jpg`. These pin both separators.

describe('assetBasename (P2-2)', () => {
  it('REGRESSION GUARD: reduces a Windows absolute path to its filename', () => {
    expect(
      assetBasename(
        'C:\\Users\\asus\\Downloads\\contemporary,-mid-century-&-modern-furniture-article\\assets\\01-1fgkejmbud8ltqmjyccu9x.jpg',
      ),
    ).toBe('01-1fgkejmbud8ltqmjyccu9x.jpg');
  });

  it('reduces a POSIX absolute path to its filename', () => {
    expect(assetBasename('/home/user/Downloads/post/assets/01-hero.jpg')).toBe('01-hero.jpg');
  });

  it('leaves a bare filename alone', () => {
    expect(assetBasename('01-hero.jpg')).toBe('01-hero.jpg');
  });

  it('keeps a filename containing spaces and parens intact', () => {
    expect(assetBasename('C:\\Downloads\\post\\assets\\01-p (1).jpg')).toBe('01-p (1).jpg');
  });
});

describe('applyAssetOutcomes — end to end with a real Chrome path (P2-2)', () => {
  it('REGRESSION GUARD: writes a relative link, never the absolute local path', () => {
    const markdown = '![Shop Decor Sale](assets/01-1fgkejmbud8ltqmjyccu9x.png)';
    const out = applyAssetOutcomes(markdown, [
      {
        asset: {
          url: 'https://images.ctfassets.net/1FgKejmbUd8LTqmjYCcu9X',
          filename: 'post/assets/01-1fgkejmbud8ltqmjyccu9x.png',
        },
        savedAs:
          'C:\\Users\\asus\\Downloads\\post\\assets\\01-1fgkejmbud8ltqmjyccu9x.jpg',
      },
    ]);

    expect(out).toBe('![Shop Decor Sale](assets/01-1fgkejmbud8ltqmjyccu9x.jpg)');
    expect(out).not.toContain('C:');
    expect(out).not.toContain('\\');
  });
});
