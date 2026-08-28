import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FRONTMATTER_TEMPLATE,
  renderFrontmatter,
  validateFrontmatterTemplate,
} from '@/markdown/metadata';

const date = new Date('2026-06-12T15:30:00Z');
const base = { url: 'https://example.com/article', byline: null, date };

describe('renderFrontmatter', () => {
  it('produces the shipped YAML frontmatter from the default template', () => {
    const fm = renderFrontmatter(DEFAULT_FRONTMATTER_TEMPLATE, {
      ...base,
      title: 'Understanding JavaScript Closures',
    });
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
    const fm = renderFrontmatter(DEFAULT_FRONTMATTER_TEMPLATE, { ...base, title: 'He said "hi"' });
    expect(fm).toContain('title: "He said \\"hi\\""');
  });

  it('escapes backslashes before quotes', () => {
    const fm = renderFrontmatter(DEFAULT_FRONTMATTER_TEMPLATE, { ...base, title: 'back\\slash' });
    expect(fm).toContain('title: "back\\\\slash"');
  });

  it('escapes newlines so a multi-line title cannot break the YAML scalar', () => {
    const fm = renderFrontmatter(DEFAULT_FRONTMATTER_TEMPLATE, { ...base, title: 'two\nlines' });
    expect(fm).toContain('title: "two\\nlines"');
    expect(fm.split('\n')).toHaveLength(5);
  });

  it('substitutes a custom template including {{byline}}', () => {
    const fm = renderFrontmatter('---\nauthor: "{{byline}}"\nlink: "{{url}}"\n---', {
      ...base,
      title: 'T',
      byline: 'Jane Doe',
    });
    expect(fm).toBe('---\nauthor: "Jane Doe"\nlink: "https://example.com/article"\n---');
  });

  it('renders a null byline as an empty string', () => {
    const fm = renderFrontmatter('---\nauthor: "{{byline}}"\n---', { ...base, title: 'T' });
    expect(fm).toBe('---\nauthor: ""\n---');
  });

  it('falls back to the default template when the template is malformed', () => {
    const fm = renderFrontmatter('title: {{title}}', { ...base, title: 'T' });
    expect(fm).toBe(renderFrontmatter(DEFAULT_FRONTMATTER_TEMPLATE, { ...base, title: 'T' }));
  });

  it('does not re-expand a placeholder that appears inside a substituted value', () => {
    const fm = renderFrontmatter('---\ntitle: "{{title}}"\n---', { ...base, title: '{{url}}' });
    expect(fm).toBe('---\ntitle: "{{url}}"\n---');
  });
});

describe('validateFrontmatterTemplate', () => {
  it('accepts the default template', () => {
    expect(validateFrontmatterTemplate(DEFAULT_FRONTMATTER_TEMPLATE)).toBeNull();
  });

  it('accepts an empty fenced block', () => {
    expect(validateFrontmatterTemplate('---\n---')).toBeNull();
  });

  it('rejects a template without --- fences', () => {
    expect(validateFrontmatterTemplate('title: "{{title}}"')).toMatch(/---/);
  });

  it('rejects a lone fence line', () => {
    expect(validateFrontmatterTemplate('---')).toMatch(/---/);
  });

  it('rejects unknown placeholders and lists the available ones', () => {
    const err = validateFrontmatterTemplate('---\nx: "{{author}}"\n---');
    expect(err).toContain('{{author}}');
    expect(err).toContain('{{byline}}');
  });
});
