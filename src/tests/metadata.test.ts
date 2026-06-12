import { describe, expect, it } from 'vitest';
import { buildFrontmatter } from '@/markdown/metadata';

describe('buildFrontmatter', () => {
  const date = new Date('2026-06-12T15:30:00Z');

  it('produces YAML frontmatter with title, source and ISO date', () => {
    const fm = buildFrontmatter('Understanding JavaScript Closures', 'https://example.com/article', date);
    expect(fm).toBe(
      [
        '---',
        'title: "Understanding JavaScript Closures"',
        'source: "https://example.com/article"',
        'exported_at: "2026-06-12"',
        '---',
      ].join('\n'),
    );
  });

  it('escapes double quotes in the title', () => {
    const fm = buildFrontmatter('He said "hi"', 'https://x.test', date);
    expect(fm).toContain('title: "He said \\"hi\\""');
  });

  it('escapes backslashes before quotes', () => {
    const fm = buildFrontmatter('back\\slash', 'https://x.test', date);
    expect(fm).toContain('title: "back\\\\slash"');
  });
});
