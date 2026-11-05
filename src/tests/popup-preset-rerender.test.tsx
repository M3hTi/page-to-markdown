import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Popup } from '@/popup/Popup';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLElement;
let root: Root;

// Long enough to skip the thin-content retry (< 200 chars waits 1 s).
const ARTICLE = `<p>${'Closures capture the variables of their enclosing scope. '.repeat(8)}</p>`;

function stubChrome(storedSettings: Record<string, unknown>) {
  let stored = { 'page-to-markdown-settings': storedSettings };
  vi.stubGlobal('chrome', {
    tabs: { query: async () => [{ id: 7, url: 'https://example.com/post' }] },
    scripting: {
      executeScript: async (opts: { files?: string[]; args?: unknown[] }) => {
        if (opts.files) return [];
        if (opts.args) {
          // The extraction call (mode + selectors); the selection probe has no args.
          return [
            {
              result: {
                ok: true,
                title: 'Closures',
                byline: null,
                url: 'https://example.com/post',
                html: ARTICLE,
                textLength: 400,
              },
            },
          ];
        }
        return [{ result: false }];
      },
    },
    storage: {
      sync: {
        get: async () => stored,
        set: async (items: typeof stored) => {
          stored = { ...stored, ...items };
        },
      },
      session: { get: async () => ({}), remove: async () => {} },
    },
    action: { setBadgeText: async () => {} },
    runtime: { openOptionsPage: () => {} },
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

async function flush() {
  for (let i = 0; i < 10; i += 1) await act(async () => {});
}

const markdown = () =>
  (container.querySelector('textarea[aria-label="Generated Markdown"]') as HTMLTextAreaElement).value;

async function togglePreset() {
  const toggle = container.querySelector('button[role="switch"]#obsidianPreset') as HTMLButtonElement;
  act(() => {
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await flush();
}

describe('Popup — toggling the Obsidian preset re-renders with the resolved settings (#4)', () => {
  it('drops the forced frontmatter when the preset goes off, and restores it when it comes back on', async () => {
    // The user's own choice is metadata OFF; only the preset forces it on.
    stubChrome({ obsidianPreset: true, includeMetadata: false, includeToc: false });
    act(() => root.render(<Popup />));
    await flush();

    expect(markdown().startsWith('---\ntitle: "Closures"')).toBe(true);

    await togglePreset(); // preset off → the stored includeMetadata:false applies
    expect(markdown().startsWith('# Closures')).toBe(true);
    expect(markdown()).not.toContain('title: "Closures"');

    await togglePreset(); // preset on again → frontmatter is pinned back on
    expect(markdown().startsWith('---\ntitle: "Closures"')).toBe(true);
  });
});
