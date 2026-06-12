import { describe, expect, it } from 'vitest';
import { buildToc, extractHeadings } from '@/markdown/toc';

describe('extractHeadings', () => {
  it('extracts headings with levels and slugs', () => {
    const md = '# Title\n\ntext\n\n## Section One\n\n### Sub';
    expect(extractHeadings(md)).toEqual([
      { level: 1, text: 'Title', slug: 'title' },
      { level: 2, text: 'Section One', slug: 'section-one' },
      { level: 3, text: 'Sub', slug: 'sub' },
    ]);
  });

  it('skips headings inside fenced code blocks', () => {
    const md = '# Real\n\n```bash\n# not a heading\n```\n\n## Also Real';
    expect(extractHeadings(md).map((h) => h.text)).toEqual(['Real', 'Also Real']);
  });

  it('deduplicates repeated slugs with -1, -2 suffixes', () => {
    const md = '## Setup\n\n## Setup\n\n## Setup';
    expect(extractHeadings(md).map((h) => h.slug)).toEqual(['setup', 'setup-1', 'setup-2']);
  });

  it('strips inline markdown from heading text', () => {
    const md = '## Using `fetch` with **care** and [links](https://x.test)';
    expect(extractHeadings(md)[0].text).toBe('Using fetch with care and links');
  });
});

describe('buildToc', () => {
  it('builds a nested list mirroring heading levels', () => {
    const md = '# A\n\n## B\n\n### C\n\n## D';
    expect(buildToc(md)).toBe(
      [
        '## Table of Contents',
        '',
        '- [A](#a)',
        '  - [B](#b)',
        '    - [C](#c)',
        '  - [D](#d)',
      ].join('\n'),
    );
  });

  it('indents relative to the shallowest heading', () => {
    const md = '## B\n\n### C';
    expect(buildToc(md)).toContain('- [B](#b)\n  - [C](#c)');
  });

  it('excludes an existing Table of Contents heading', () => {
    const md = '# A\n\n## Table of Contents\n\n## B';
    const toc = buildToc(md);
    expect(toc).not.toContain('[Table of Contents]');
    expect(toc).toContain('- [B](#b)');
  });

  it('returns empty string when there are no headings', () => {
    expect(buildToc('just text')).toBe('');
  });
});
