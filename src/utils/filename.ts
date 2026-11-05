/**
 * Slugified, cross-platform-safe filename from a page title.
 * Strips characters illegal on Windows/macOS/Linux, collapses dashes,
 * trims to 80 chars, and falls back to "page-export" when nothing remains.
 *
 * Also strips []#^, which are legal in a filename but break an Obsidian
 * wikilink: `[[c#-basics]]` reads the `#` as a heading reference (P3-2).
 * Applied unconditionally rather than behind the preset — no export is worse
 * off for losing them, so there is nothing to gate.
 */
export function slugifyTitle(title: string): string {
  // Chrome rejects ("Invalid filename") any path component it can't write
  // portably: ~ and Unicode format chars (ZWNJ, LRM, BOM…) anywhere, dots or
  // whitespace at either end, and Windows device names. A slug is a path
  // component, so it must avoid all of them.
  const slug = title
    .toLowerCase()
    .replace(/[<>:"/\\|?*[\]#^~\p{Cc}\p{Cf}]/gu, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 80)
    .replace(/[-.]+$/, '');
  if (!slug) return 'page-export';
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/.test(slug) ? `_${slug}` : slug;
}

export function markdownFilename(title: string): string {
  return `${slugifyTitle(title)}.md`;
}
