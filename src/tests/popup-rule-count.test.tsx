import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Popup } from '@/popup/Popup';
import { SITE_OVERRIDES_STORAGE_KEY } from '@/utils/site-overrides';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Picker spec §5a/§7: the popup says how many of this site's removal rules ran,
// and how many extraction skipped because they would have emptied the page.

const ARTICLE = `<p>${'Closures capture the variables of their enclosing scope. '.repeat(8)}</p>`;

let container: HTMLElement;
let root: Root;
let openOptionsPage: ReturnType<typeof vi.fn>;
let extractionArgs: unknown[] | null;

function stubChrome(opts: {
  rules?: string[];
  skipped?: string[];
  pendingSelection?: boolean;
}) {
  extractionArgs = null;
  openOptionsPage = vi.fn();
  const stored: Record<string, unknown> = {
    'page-to-markdown-settings': { includeMetadata: false, includeToc: false },
  };
  if (opts.rules) stored[SITE_OVERRIDES_STORAGE_KEY] = { 'example.com': opts.rules };
  vi.stubGlobal('chrome', {
    tabs: { query: async () => [{ id: 7, url: 'https://example.com/post' }] },
    scripting: {
      executeScript: async (call: { files?: string[]; args?: unknown[] }) => {
        if (call.files) return [];
        if (call.args) {
          extractionArgs = call.args;
          return [
            {
              result: {
                ok: true,
                title: 'Closures',
                byline: null,
                url: 'https://example.com/post',
                html: ARTICLE,
                textLength: 400,
                skippedSiteSelectors: opts.skipped ?? [],
              },
            },
          ];
        }
        return [{ result: false }];
      },
    },
    storage: {
      sync: { get: async () => stored, set: async () => {} },
      session: {
        get: async () => (opts.pendingSelection ? { 'pending-selection-capture': Date.now() } : {}),
        remove: async () => {},
      },
    },
    action: { setBadgeText: async () => {} },
    runtime: { openOptionsPage },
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

async function openPopup() {
  act(() => root.render(<Popup />));
  for (let i = 0; i < 10; i += 1) await act(async () => {});
}

const ruleLine = () =>
  Array.from(container.querySelectorAll('p')).find((p) => p.textContent?.includes('removal rule'));

describe('Popup rule-count line (§5a, §7)', () => {
  it('shows active rules and the skipped note', async () => {
    stubChrome({ rules: ['.promo', '.related', '.post-body'], skipped: ['.post-body'] });
    await openPopup();

    expect(extractionArgs).toEqual(['whole-page', ['.promo', '.related', '.post-body']]);
    expect(ruleLine()?.textContent).toBe(
      '2 removal rules active on this site · 1 skipped because it would have removed most of the page · Manage',
    );
  });

  it('uses singular and plural correctly and omits the note when nothing was skipped', async () => {
    stubChrome({ rules: ['.promo'] });
    await openPopup();
    expect(ruleLine()?.textContent).toBe('1 removal rule active on this site · Manage');
  });

  it('pluralises the skipped note', async () => {
    stubChrome({ rules: ['body', 'html'], skipped: ['body', 'html'] });
    await openPopup();
    expect(ruleLine()?.textContent).toBe(
      '0 removal rules active on this site · 2 skipped because they would have removed most of the page · Manage',
    );
  });

  it('Manage opens the options page', async () => {
    stubChrome({ rules: ['.promo'] });
    await openPopup();
    const manage = Array.from(ruleLine()!.querySelectorAll('button')).find(
      (b) => b.textContent === 'Manage',
    )!;
    act(() => {
      manage.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(openOptionsPage).toHaveBeenCalled();
  });

  it('shows no line when the site has no rules', async () => {
    stubChrome({});
    await openPopup();
    expect(container.querySelector('textarea[aria-label="Generated Markdown"]')).not.toBeNull();
    expect(ruleLine()).toBeUndefined();
  });

  it('shows no line for a selection capture, where rules do not apply', async () => {
    stubChrome({ rules: ['.promo'], pendingSelection: true });
    await openPopup();
    expect(extractionArgs?.[0]).toBe('selection');
    expect(container.querySelector('textarea[aria-label="Generated Markdown"]')).not.toBeNull();
    expect(ruleLine()).toBeUndefined();
  });
});
