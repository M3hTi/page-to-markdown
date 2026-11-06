/**
 * GitHub-style heading slug: lowercase, punctuation stripped, spaces → dashes.
 * Unicode letters, combining marks (e.g. the Persian ezafe U+0654) and numbers
 * are kept and format characters (ZWNJ) dropped, matching github-slugger.
 */
export function githubSlug(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
    .replace(/\s+/g, '-');
}

/** Deduplicates repeated slugs with -1, -2 ... suffixes (GitHub behavior). */
export class SlugDeduper {
  private counts = new Map<string, number>();

  next(slug: string): string {
    const seen = this.counts.get(slug);
    if (seen === undefined) {
      this.counts.set(slug, 0);
      return slug;
    }
    const n = seen + 1;
    this.counts.set(slug, n);
    return `${slug}-${n}`;
  }
}
