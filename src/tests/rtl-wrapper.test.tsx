import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { convertCapturedSelection, convertToMarkdown } from '@/markdown/converter';
import { planDownload } from '@/utils/image-assets';
import { withObsidianPreset } from '@/utils/obsidian';
import { DEFAULT_SETTINGS, type ExtractionSuccess, type Settings } from '@/types';
import { Popup } from '@/popup/Popup';
import { BatchApp } from '@/batch/BatchApp';
import { OptionsApp } from '@/options/OptionsApp';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// RTL item 2: when the content is right-to-left and the "Right-to-left
// wrapper" setting is on (the default), the output is laid out RTL by an HTML
// block: frontmatter first and outside, then <div dir="rtl">, a blank line, the
// body (table of contents included), a blank line, </div>. LTR output must not
// change by a single byte.

const NOW = new Date('2026-11-06T12:00:00Z');
const ARTICLE = '<h2>اوایل زندگی</h2><p>کاردناس در <a href="/wiki/x">مکزیکو</a> به دنیا آمد.</p>';
const fa: ExtractionSuccess = {
  ok: true,
  title: 'کاردناس',
  byline: null,
  url: 'https://fa.wikipedia.org/wiki/k',
  html: ARTICLE,
  textLength: 400,
  dir: 'rtl',
};
const en: ExtractionSuccess = {
  ok: true,
  title: 'Closures',
  byline: null,
  url: 'https://example.com/post',
  html: '<h2>Intro</h2><p>Hello <a href="/x">world</a>.</p>',
  textLength: 400,
};
const settings = (over: Partial<Settings> = {}): Settings => ({ ...DEFAULT_SETTINGS, ...over });

describe('converter: the RTL wrapper', () => {
  it('frontmatter outside, then the wrapper around the TOC and body, with blank lines', () => {
    expect(convertToMarkdown(fa, settings(), NOW)).toBe(
      [
        '---',
        'title: "کاردناس"',
        'source: "https://fa.wikipedia.org/wiki/k"',
        'exported_at: "2026-11-06"',
        '---',
        '',
        '<div dir="rtl">',
        '',
        '## Table of Contents',
        '',
        '- [کاردناس](#کاردناس)',
        '  - [اوایل زندگی](#اوایل-زندگی)',
        '',
        '# کاردناس',
        '',
        '## اوایل زندگی',
        '',
        'کاردناس در [مکزیکو](https://fa.wikipedia.org/wiki/x) به دنیا آمد.',
        '',
        '</div>',
        '',
      ].join('\n'),
    );
  });

  it('without frontmatter, the output starts with the wrapper', () => {
    const md = convertToMarkdown(fa, settings({ includeMetadata: false, includeToc: false }), NOW);
    expect(md).toBe('<div dir="rtl">\n\n# کاردناس\n\n## اوایل زندگی\n\nکاردناس در [مکزیکو](https://fa.wikipedia.org/wiki/x) به دنیا آمد.\n\n</div>\n');
  });

  it('with the setting off, RTL content is output exactly as LTR content is', () => {
    const { dir: _dir, ...asLtr } = fa;
    expect(convertToMarkdown(fa, settings({ rtlWrapper: false }), NOW)).toBe(
      convertToMarkdown(asLtr, settings({ rtlWrapper: false }), NOW),
    );
    expect(convertToMarkdown(fa, settings({ rtlWrapper: false }), NOW)).not.toContain('<div dir');
  });

  it('wraps an RTL selection too', () => {
    const outcome = convertCapturedSelection(fa, settings({ includeMetadata: false }), NOW);
    expect(outcome.kind).toBe('ready');
    if (outcome.kind === 'ready') {
      expect(outcome.markdown.startsWith('<div dir="rtl">\n\n')).toBe(true);
      expect(outcome.markdown.endsWith('\n\n</div>\n')).toBe(true);
    }
  });
});

describe('LTR output is byte-for-byte unchanged', () => {
  it('pins today\'s LTR output exactly', () => {
    expect(convertToMarkdown(en, settings(), NOW)).toBe(
      [
        '---',
        'title: "Closures"',
        'source: "https://example.com/post"',
        'exported_at: "2026-11-06"',
        '---',
        '',
        '## Table of Contents',
        '',
        '- [Closures](#closures)',
        '  - [Intro](#intro)',
        '',
        '# Closures',
        '',
        '## Intro',
        '',
        'Hello [world](https://example.com/x).',
        '',
      ].join('\n'),
    );
  });

  it.each([
    ['defaults', {}],
    ['no metadata, no TOC', { includeMetadata: false, includeToc: false }],
    ['wrapper setting off', { rtlWrapper: false }],
    ['Obsidian preset', { obsidianPreset: true }],
  ])('dir "ltr" and no dir give identical output (%s)', (_name, over) => {
    const s = withObsidianPreset(settings(over as Partial<Settings>));
    expect(convertToMarkdown({ ...en, dir: 'ltr' }, s, NOW)).toBe(convertToMarkdown(en, s, NOW));
  });
});

describe('the Obsidian preset', () => {
  it('keeps the forced frontmatter outside the wrapper, and never pins the wrapper off', () => {
    const s = withObsidianPreset(settings({ obsidianPreset: true, includeMetadata: false }));
    expect(s.rtlWrapper).toBe(true);
    const md = convertToMarkdown(fa, s, NOW);
    expect(md.startsWith('---\ntitle: "کاردناس"')).toBe(true);
    expect(md).toContain('---\n\n<div dir="rtl">\n\n## Table of Contents');
    expect(md.endsWith('\n\n</div>\n')).toBe(true);
  });
});

describe('Download plan', () => {
  const withImage = convertToMarkdown(
    { ...fa, html: `${ARTICLE}<p><img src="https://upload.wikimedia.org/a/Cardenas.jpg" alt="کاردناس"></p>` },
    settings(),
    NOW,
  );

  it('images off: the .md is the wrapped Markdown as is, under the title-based name', () => {
    const plan = planDownload(withImage, 'کاردناس', false);
    expect(plan.markdown).toBe(withImage);
    expect(plan.mdFilename).toBe('کاردناس.md');
  });

  it('images on: links inside the wrapper are rewritten, the wrapper is kept', () => {
    const plan = planDownload(withImage, 'کاردناس', true);
    expect(plan.mdFilename).toBe('کاردناس/کاردناس.md');
    expect(plan.markdown).toContain('![کاردناس](assets/01-cardenas.jpg)');
    expect(plan.markdown).toContain('---\n\n<div dir="rtl">\n\n');
    expect(plan.markdown.endsWith('\n\n</div>\n')).toBe(true);
  });
});

// --- Popup, Batch and Options harness -------------------------------------
let container: HTMLElement;
let root: Root;
let blobs: Map<string, Blob>;
let downloads: Array<{ url: string; filename?: string }>;

function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsText(blob);
  });
}
const writtenFiles = async () =>
  Promise.all(downloads.map(async (d) => ({ filename: d.filename, text: await readBlob(blobs.get(d.url)!) })));

function stubChrome(payloads: ExtractionSuccess[], tabUrl = 'https://fa.wikipedia.org/wiki/k') {
  blobs = new Map();
  downloads = [];
  let n = 0;
  let call = 0;
  vi.stubGlobal('URL', Object.assign(URL, {
    createObjectURL: (blob: Blob) => {
      const url = `blob:test/${(n += 1)}`;
      blobs.set(url, blob);
      return url;
    },
    revokeObjectURL: () => {},
  }));
  vi.stubGlobal('chrome', {
    tabs: { query: async () => [{ id: 7, url: tabUrl, title: 'tab' }] },
    scripting: {
      executeScript: async (opts: { files?: string[]; args?: unknown[] }) => {
        if (opts.files) return [];
        if (opts.args) return [{ result: payloads[Math.min(call++, payloads.length - 1)] }];
        return [{ result: false }];
      },
    },
    storage: {
      sync: { QUOTA_BYTES_PER_ITEM: 8192, get: async () => ({}), set: vi.fn(async () => {}) },
      session: { get: async () => ({}), remove: async () => {} },
      onChanged: { addListener: () => {}, removeListener: () => {} },
    },
    action: { setBadgeText: async () => {} },
    runtime: { openOptionsPage: () => {}, lastError: undefined },
    permissions: {
      request: (_p: unknown, cb: (granted: boolean) => void) => cb(true),
      contains: (_p: unknown, cb: (granted: boolean) => void) => cb(true),
    },
    downloads: {
      download: (opts: { url: string; filename?: string }, cb: (id: number) => void) => {
        downloads.push(opts);
        cb(downloads.length);
      },
      search: (_q: unknown, cb: (items: unknown[]) => void) => cb([]),
      onChanged: { addListener: () => {}, removeListener: () => {} },
    },
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function flush(times = 10) {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}
const button = (text: string) =>
  Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.trim() === text) as HTMLButtonElement;

describe('Popup: Copy and Download carry the wrapper', () => {
  it('Copy puts the wrapped Markdown on the clipboard', async () => {
    const writeText = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    stubChrome([fa]);
    act(() => root.render(<Popup />));
    await flush();
    await act(async () => button('Copy').click());
    await flush(2);
    const copied = writeText.mock.calls[0][0];
    expect(copied).toContain('---\n\n<div dir="rtl">\n\n## Table of Contents');
    expect(copied.endsWith('\n\n</div>\n')).toBe(true);
  });

  it('Download writes the wrapped Markdown under the title-based name', async () => {
    stubChrome([fa]);
    act(() => root.render(<Popup />));
    await flush();
    await act(async () => button('Download').click());
    await flush(4);
    const [file] = await writtenFiles();
    expect(file.filename).toBe('کاردناس.md');
    expect(file.text).toContain('---\n\n<div dir="rtl">\n\n');
    expect(file.text.endsWith('\n\n</div>\n')).toBe(true);
  });
});

describe('Batch export carries the wrapper', () => {
  async function runBatch(mode: 'per-tab' | 'single-file') {
    stubChrome([fa]);
    act(() =>
      root.render(
        <BatchApp loadTabs={async () => [{ id: 1, title: 'کاردناس', url: fa.url }] as chrome.tabs.Tab[]} />,
      ),
    );
    await flush();
    if (mode === 'single-file') act(() => (container.querySelector('#single-file') as HTMLInputElement).click());
    const exportButton = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Export'),
    )!;
    await act(async () => exportButton.click());
    await flush(6);
    return writtenFiles();
  }

  it('one file per tab: the RTL tab is wrapped, frontmatter outside', async () => {
    const [file] = await runBatch('per-tab');
    expect(file.text.startsWith('---\n')).toBe(true);
    expect(file.text).toContain('---\n\n<div dir="rtl">\n\n');
    expect(file.text.endsWith('\n\n</div>\n')).toBe(true);
  });

  it('one file: the RTL section is wrapped (frontmatter is omitted there)', async () => {
    const [file] = await runBatch('single-file');
    expect(file.text.startsWith('<div dir="rtl">\n\n')).toBe(true);
    expect(file.text.endsWith('\n\n</div>\n')).toBe(true);
  });
});

describe('Options page: the "Right-to-left wrapper" setting', () => {
  it('is on by default and can be turned off', async () => {
    stubChrome([fa]);
    act(() => root.render(<OptionsApp loadOverrides={async () => ({})} persistOverrides={async () => {}} />));
    await flush();
    const toggle = container.querySelector<HTMLButtonElement>('button[role="switch"]#rtlWrapper');
    expect(toggle).not.toBeNull();
    expect(container.querySelector('label[for="rtlWrapper"]')?.textContent).toBe('Right-to-left wrapper');
    expect(toggle!.getAttribute('aria-checked')).toBe('true');
    act(() => toggle!.click());
    await flush(2);
    expect(toggle!.getAttribute('aria-checked')).toBe('false');
    const set = chrome.storage.sync.set as unknown as ReturnType<typeof vi.fn>;
    expect(set).toHaveBeenCalledWith({
      'page-to-markdown-settings': expect.objectContaining({ rtlWrapper: false }),
    });
  });
});
