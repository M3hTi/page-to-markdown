import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MarkdownTabs } from '@/popup/components/MarkdownTabs';
import { Popup } from '@/popup/Popup';
import type { ExtractionSuccess } from '@/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// RTL item 3: when the content is right-to-left, the popup's Preview shows it
// right-to-left. The raw <div dir="rtl"> wrapper in the Markdown must not leak
// into the preview as literal text.

let container: HTMLElement;
let root: Root;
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

function openPreview(): HTMLElement {
  const trigger = Array.from(container.querySelectorAll('[role="tab"]')).find((t) =>
    t.textContent?.includes('Preview'),
  )!;
  act(() => {
    trigger.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  });
  return container.querySelector('.markdown-preview') as HTMLElement;
}

const WRAPPED = '<div dir="rtl">\n\n# کاردناس\n\nکاردناس در مکزیکو به دنیا آمد.\n\n</div>\n';

describe('MarkdownTabs preview direction', () => {
  it('is right-to-left for RTL content, and shows no literal wrapper tag', () => {
    act(() => root.render(<MarkdownTabs markdown={WRAPPED} dir="rtl" />));
    const preview = openPreview();
    expect(preview.getAttribute('dir')).toBe('rtl');
    expect(preview.textContent).toContain('کاردناس در مکزیکو به دنیا آمد.');
    expect(preview.textContent).not.toContain('<div');
    expect(preview.textContent).not.toContain('</div>');
  });

  it('carries no dir attribute for LTR content (unchanged DOM)', () => {
    act(() => root.render(<MarkdownTabs markdown={'# Closures\n\nHello.\n'} dir="ltr" />));
    expect(openPreview().hasAttribute('dir')).toBe(false);
    act(() => root.render(<MarkdownTabs markdown={'# Closures\n\nHello.\n'} />));
    expect(openPreview().hasAttribute('dir')).toBe(false);
  });
});

describe('Popup preview follows the extracted content direction', () => {
  function stubChrome(payload: ExtractionSuccess) {
    vi.stubGlobal('chrome', {
      tabs: { query: async () => [{ id: 7, url: payload.url }] },
      scripting: {
        executeScript: async (opts: { files?: string[]; args?: unknown[] }) => {
          if (opts.files) return [];
          if (opts.args) return [{ result: payload }];
          return [{ result: false }];
        },
      },
      storage: {
        sync: { get: async () => ({}), set: async () => {} },
        session: { get: async () => ({}), remove: async () => {} },
      },
      action: { setBadgeText: async () => {} },
      runtime: { openOptionsPage: () => {} },
    });
  }
  const base = { ok: true as const, byline: null, textLength: 400 };

  it.each([
    ['rtl', 'rtl', { title: 'کاردناس', url: 'https://fa.wikipedia.org/wiki/k', html: '<p>کاردناس در مکزیکو به دنیا آمد.</p>', dir: 'rtl' as const }],
    ['ltr', null, { title: 'Closures', url: 'https://example.com/post', html: '<p>Hello world.</p>' }],
  ])('%s content: preview dir is %s', async (_name, expected, payload) => {
    stubChrome({ ...base, ...payload });
    act(() => root.render(<Popup />));
    for (let i = 0; i < 10; i += 1) await act(async () => {});
    expect(openPreview().getAttribute('dir')).toBe(expected);
  });
});
