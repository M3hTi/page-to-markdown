import { describe, expect, it } from 'vitest';
import { applyAssetOutcomes, planDownload } from '@/utils/image-assets';

// planDownload is the whole of P2-2's logic: it decides the download layout and
// rewrites the Markdown. The chrome.downloads calls it feeds stay thin and
// untested, matching the site-overrides-storage.ts precedent.

const img = (alt: string, url: string) => `![${alt}](${url})`;

describe('planDownload — images off (P2-2)', () => {
  it('leaves the Markdown and the flat filename untouched', () => {
    const md = `# Hi\n\n${img('Hero', 'https://cdn.example.com/hero.jpg')}\n`;
    const plan = planDownload(md, 'Understanding Closures', false);

    expect(plan.markdown).toBe(md);
    expect(plan.mdFilename).toBe('understanding-closures.md');
    expect(plan.assets).toEqual([]);
  });
});

describe('planDownload — images on (P2-2)', () => {
  it('moves the .md into a folder beside assets/ and rewrites to a relative path', () => {
    const md = `# Hi\n\n${img('Hero', 'https://cdn.example.com/photos/hero.jpg')}\n`;
    const plan = planDownload(md, 'Understanding Closures', true);

    expect(plan.mdFilename).toBe('understanding-closures/understanding-closures.md');
    expect(plan.markdown).toBe('# Hi\n\n![Hero](assets/01-hero.jpg)\n');
    expect(plan.assets).toEqual([
      {
        url: 'https://cdn.example.com/photos/hero.jpg',
        filename: 'understanding-closures/assets/01-hero.jpg',
      },
    ]);
  });

  it('numbers assets in document order', () => {
    const md = [
      img('a', 'https://e.com/one.png'),
      img('b', 'https://e.com/two.png'),
      img('c', 'https://e.com/three.png'),
    ].join('\n\n');
    const plan = planDownload(md, 'Post', true);

    expect(plan.assets.map((a) => a.filename)).toEqual([
      'post/assets/01-one.png',
      'post/assets/02-two.png',
      'post/assets/03-three.png',
    ]);
  });

  it('downloads a repeated URL once and points both references at it', () => {
    const url = 'https://e.com/logo.png';
    const plan = planDownload(`${img('a', url)}\n\n${img('b', url)}`, 'Post', true);

    expect(plan.assets).toHaveLength(1);
    expect(plan.markdown).toBe('![a](assets/01-logo.png)\n\n![b](assets/01-logo.png)');
  });

  it('keeps a stable name when two URLs share a basename', () => {
    const plan = planDownload(
      `${img('a', 'https://e.com/x/photo.jpg')}\n\n${img('b', 'https://e.com/y/photo.jpg')}`,
      'Post',
      true,
    );

    expect(plan.assets.map((a) => a.filename)).toEqual([
      'post/assets/01-photo.jpg',
      'post/assets/02-photo.jpg',
    ]);
  });

  it('slugifies a basename with spaces, case, and percent-encoding', () => {
    const plan = planDownload(img('a', 'https://e.com/My%20Great%20Photo.PNG'), 'Post', true);
    expect(plan.assets[0].filename).toBe('post/assets/01-my-great-photo.png');
  });

  it('falls back to .png when the URL carries no usable extension', () => {
    const plan = planDownload(img('a', 'https://e.com/render?id=42'), 'Post', true);
    expect(plan.assets[0].filename).toBe('post/assets/01-render.png');
  });

  it('falls back to .png when the extension is not an image extension', () => {
    const plan = planDownload(img('a', 'https://e.com/track.php'), 'Post', true);
    expect(plan.assets[0].filename).toBe('post/assets/01-track.png');
  });

  it('names an asset whose URL is a bare directory', () => {
    const plan = planDownload(img('a', 'https://e.com/'), 'Post', true);
    expect(plan.assets[0].filename).toBe('post/assets/01-image.png');
  });

  it('escapes nothing in alt text it does not own', () => {
    const plan = planDownload(img('a \\[bracketed\\] caption', 'https://e.com/p.png'), 'Post', true);
    expect(plan.markdown).toBe('![a \\[bracketed\\] caption](assets/01-p.png)');
  });
});

describe('planDownload — URLs it deliberately leaves alone (P2-2)', () => {
  it('skips data: URLs, which are already inline', () => {
    const md = img('a', 'data:image/png;base64,iVBORw0KGgo=');
    const plan = planDownload(md, 'Post', true);

    expect(plan.assets).toEqual([]);
    expect(plan.markdown).toBe(md);
  });

  it('REGRESSION GUARD: captures a URL containing parens whole, not truncated at the first )', () => {
    const plan = planDownload(img('a', 'https://e.com/File(1).png'), 'Post', true);

    expect(plan.assets).toEqual([
      { url: 'https://e.com/File(1).png', filename: 'post/assets/01-file1.png' },
    ]);
    expect(plan.markdown).toBe('![a](assets/01-file1.png)');
  });

  it('still creates the folder layout when every image was skipped', () => {
    const plan = planDownload(img('a', 'data:image/png;base64,x'), 'Post', true);
    expect(plan.mdFilename).toBe('post/post.md');
  });

  it('leaves link syntax alone — only images are collected', () => {
    const md = '[a link](https://e.com/page.png)';
    const plan = planDownload(md, 'Post', true);

    expect(plan.assets).toEqual([]);
    expect(plan.markdown).toBe(md);
  });
});

describe('applyAssetOutcomes — reconciling with what Chrome actually saved (P2-2)', () => {
  const asset = (filename: string, url: string) => ({ url, filename });

  it('rewrites the link when Chrome corrected the extension', () => {
    // Chrome renames .png -> .jpg when the bytes are a JPEG, which is exactly
    // what an extension-less CDN URL produces.
    const md = '![a](assets/01-photo.png)';
    const out = applyAssetOutcomes(md, [
      { asset: asset('post/assets/01-photo.png', 'https://e.com/photo'), savedAs: '01-photo.jpg' },
    ]);
    expect(out).toBe('![a](assets/01-photo.jpg)');
  });

  it('rewrites every reference to a repeated image', () => {
    const md = '![a](assets/01-p.png)\n\n![b](assets/01-p.png)';
    const out = applyAssetOutcomes(md, [
      { asset: asset('post/assets/01-p.png', 'https://e.com/p'), savedAs: '01-p.webp' },
    ]);
    expect(out).toBe('![a](assets/01-p.webp)\n\n![b](assets/01-p.webp)');
  });

  it('follows Chrome uniquifying a name that already existed', () => {
    const md = '![a](assets/01-p.jpg)';
    const out = applyAssetOutcomes(md, [
      { asset: asset('post/assets/01-p.jpg', 'https://e.com/p.jpg'), savedAs: '01-p (1).jpg' },
    ]);
    expect(out).toBe('![a](<assets/01-p (1).jpg>)');
  });

  it('restores the absolute URL for an image that failed to save', () => {
    const md = '![a](assets/01-p.png)';
    const out = applyAssetOutcomes(md, [
      { asset: asset('post/assets/01-p.png', 'https://e.com/p.png'), savedAs: null },
    ]);
    expect(out).toBe('![a](https://e.com/p.png)');
  });

  it('leaves the Markdown untouched when the saved name matches what was asked', () => {
    const md = '![a](assets/01-p.jpg)\n\ntext';
    const out = applyAssetOutcomes(md, [
      { asset: asset('post/assets/01-p.jpg', 'https://e.com/p.jpg'), savedAs: '01-p.jpg' },
    ]);
    expect(out).toBe(md);
  });

  it('does not corrupt a name that is a prefix of another', () => {
    const md = '![a](assets/01-p.png)\n![b](assets/01-p.png.png)';
    const out = applyAssetOutcomes(md, [
      { asset: asset('post/assets/01-p.png', 'https://e.com/a'), savedAs: '01-p.jpg' },
      { asset: asset('post/assets/01-p.png.png', 'https://e.com/b'), savedAs: '01-p.png.gif' },
    ]);
    expect(out).toBe('![a](assets/01-p.jpg)\n![b](assets/01-p.png.gif)');
  });
});
