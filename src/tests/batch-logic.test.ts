import { describe, expect, it, vi } from 'vitest';
import {
  batchFilename,
  concatenateExports,
  exportableTabs,
  runBatchExport,
  uniqueFilename,
  type BatchTab,
  type TabExportResult,
} from '@/batch/batch-logic';

const tab = (id: number, title: string, url: string): chrome.tabs.Tab =>
  ({ id, title, url }) as chrome.tabs.Tab;

describe('exportableTabs (P3-1)', () => {
  it('keeps http(s) tabs and maps them to id/title/url', () => {
    expect(
      exportableTabs([
        tab(1, 'Closures', 'https://example.com/a'),
        tab(2, 'Plain HTTP', 'http://example.org/b'),
      ]),
    ).toEqual([
      { id: 1, title: 'Closures', url: 'https://example.com/a' },
      { id: 2, title: 'Plain HTTP', url: 'http://example.org/b' },
    ]);
  });

  it('drops restricted pages, non-http schemes and tabs with no id', () => {
    const kept = exportableTabs([
      tab(1, 'Settings', 'chrome://settings'),
      tab(2, 'Store', 'https://chromewebstore.google.com/detail/x'),
      tab(3, 'A file', 'file:///C:/notes.md'),
      tab(4, 'Extension page', 'chrome-extension://abc/options.html'),
      { title: 'No id', url: 'https://example.com' } as chrome.tabs.Tab,
      tab(6, 'Keep me', 'https://example.com/keep'),
    ]);
    expect(kept).toEqual([{ id: 6, title: 'Keep me', url: 'https://example.com/keep' }]);
  });

  it('falls back to the URL when a tab has no usable title', () => {
    expect(exportableTabs([tab(1, '   ', 'https://example.com/a')])[0].title).toBe(
      'https://example.com/a',
    );
  });
});

describe('runBatchExport (P3-1)', () => {
  const tabs: BatchTab[] = [
    { id: 1, title: 'One', url: 'https://example.com/1' },
    { id: 2, title: 'Two', url: 'https://example.com/2' },
    { id: 3, title: 'Three', url: 'https://example.com/3' },
  ];

  it('ACCEPTANCE: a mixed batch reports accurate per-tab status and never aborts', async () => {
    const convertTab = vi.fn(async (t: BatchTab) => {
      if (t.id === 1) throw new Error('injection failed');
      if (t.id === 2) return null; // no readable content
      return '# Three\n\nbody';
    });

    const results = await runBatchExport(tabs, { convertTab });

    expect(convertTab).toHaveBeenCalledTimes(3); // the throw did not stop the loop
    expect(results.map((r) => [r.tab.id, r.status])).toEqual([
      [1, 'failed'],
      [2, 'no-content'],
      [3, 'ok'],
    ]);
    expect(results[2].markdown).toBe('# Three\n\nbody');
    expect(results[0].markdown).toBeNull();
  });

  it('runs sequentially, reporting progress as each tab settles', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const progress: Array<[number, number, string]> = [];

    await runBatchExport(tabs, {
      convertTab: async () => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await Promise.resolve();
        inFlight -= 1;
        return '# x';
      },
      onResult: (result, done, total) => progress.push([done, total, result.tab.title]),
    });

    expect(maxInFlight).toBe(1);
    expect(progress).toEqual([
      [1, 3, 'One'],
      [2, 3, 'Two'],
      [3, 3, 'Three'],
    ]);
  });

  it('returns an empty list for no tabs', async () => {
    const convertTab = vi.fn();
    expect(await runBatchExport([], { convertTab })).toEqual([]);
    expect(convertTab).not.toHaveBeenCalled();
  });
});

describe('concatenateExports (P3-1)', () => {
  const result = (id: number, markdown: string | null): TabExportResult => ({
    tab: { id, title: `T${id}`, url: `https://example.com/${id}` },
    status: markdown === null ? 'failed' : 'ok',
    markdown,
  });

  it('joins converted sections with a horizontal rule and drops the rest', () => {
    expect(
      concatenateExports([result(1, '# One\n\nbody one'), result(2, null), result(3, '# Three\n')]),
    ).toBe('# One\n\nbody one\n\n---\n\n# Three\n');
  });

  it('returns an empty string when nothing converted', () => {
    expect(concatenateExports([result(1, null)])).toBe('');
  });
});

describe('filenames (P3-1)', () => {
  it('dates the single-file export', () => {
    expect(batchFilename(new Date('2026-06-12T15:30:00Z'))).toBe(
      'page-to-markdown-export-2026-06-12.md',
    );
  });

  it('numbers repeated titles instead of letting Chrome re-suffix them', () => {
    const taken = new Set<string>();
    expect(uniqueFilename('My Page', taken)).toBe('my-page.md');
    expect(uniqueFilename('My Page', taken)).toBe('my-page-2.md');
    expect(uniqueFilename('My Page', taken)).toBe('my-page-3.md');
    expect(uniqueFilename('Other', taken)).toBe('other.md');
  });
});
