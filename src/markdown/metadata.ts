/** YAML frontmatter block for the exported Markdown. */
export function buildFrontmatter(title: string, source: string, date: Date = new Date()): string {
  const escapedTitle = title.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const exportedAt = date.toISOString().slice(0, 10);
  return [
    '---',
    `title: "${escapedTitle}"`,
    `source: "${source}"`,
    `exported_at: "${exportedAt}"`,
    '---',
  ].join('\n');
}
