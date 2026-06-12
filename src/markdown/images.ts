/**
 * Resolves an image element's source to an absolute URL against the page URL.
 * Prefers src, falls back to data-src / first srcset candidate for
 * lazy-loaded images. Returns null when no usable source exists.
 */
export function resolveImageUrl(img: Element, baseUrl: string): string | null {
  let src = img.getAttribute('src')?.trim() || img.getAttribute('data-src')?.trim() || '';

  if (!src) {
    const srcset = img.getAttribute('srcset') ?? img.getAttribute('data-srcset') ?? '';
    const first = srcset.split(',')[0]?.trim().split(/\s+/)[0];
    if (first) src = first;
  }
  if (!src || src.startsWith('data:')) return src || null;

  try {
    return new URL(src, baseUrl).href;
  } catch {
    return null;
  }
}

export function imageAltText(img: Element): string {
  return img.getAttribute('alt')?.trim() || 'Image';
}
