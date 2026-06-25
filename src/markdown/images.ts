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
  // An explicit empty alt (alt="") is a deliberate "decorative image" signal —
  // preserve it as ![](src) rather than inventing placeholder text. Only a
  // missing alt attribute falls back to "Image".
  const alt = img.getAttribute('alt');
  return alt === null ? 'Image' : alt.trim();
}
