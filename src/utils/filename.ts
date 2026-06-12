/**
 * Slugified, cross-platform-safe filename from a page title.
 * Strips characters illegal on Windows/macOS/Linux, collapses dashes,
 * trims to 80 chars, and falls back to "page-export" when nothing remains.
 */
export function slugifyTitle(title: string): string {
  // eslint-disable-next-line no-control-regex
  const slug = title
    .toLowerCase()
    .replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
  return slug || 'page-export';
}

export function markdownFilename(title: string): string {
  return `${slugifyTitle(title)}.md`;
}
