import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { OptionsApp } from '@/options/OptionsApp';
import { DEFAULT_FRONTMATTER_TEMPLATE } from '@/markdown/metadata';
import type { SiteOverrides } from '@/types';

// Render with the already-installed react-dom (no RTL), matching
// hostname-card.test.tsx / settings-panel.test.tsx.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLElement;
let root: Root;
let syncSet: ReturnType<typeof vi.fn>;

// OptionsApp reads the shared settings object (for the frontmatter template)
// on top of its injected override loaders, so chrome.storage.sync has to be
// real enough to resolve.
function stubChromeSync(stored: Record<string, unknown> = {}) {
  syncSet = vi.fn(async () => {});
  vi.stubGlobal('chrome', {
    storage: {
      sync: { QUOTA_BYTES_PER_ITEM: 8192, get: async () => stored, set: syncSet },
      onChanged: { addListener: () => {}, removeListener: () => {} },
    },
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  stubChromeSync();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function render(ui: ReactElement): void {
  act(() => {
    root.render(ui);
  });
}

const buttonByText = (text: string) =>
  Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.includes(text),
  ) as HTMLButtonElement;

describe('OptionsApp — initial-load race guard (P2-1)', () => {
  it('persists nothing when Save is clicked before the initial load resolves', async () => {
    const persistOverrides = vi.fn(async () => {});
    // A loader that never resolves keeps the component in its pre-loaded state.
    render(
      <OptionsApp
        loadOverrides={() => new Promise<SiteOverrides>(() => {})}
        persistOverrides={persistOverrides}
      />,
    );
    await act(async () => {}); // settings load resolves; the overrides load never does
    const save = buttonByText('Save');
    expect(save.disabled).toBe(true);
    act(() => {
      save.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(persistOverrides).not.toHaveBeenCalled();
  });

  it('enables Save and persists the loaded overrides once the load resolves', async () => {
    // Proves the guard releases — without this, a permanently-disabled Save
    // button would also satisfy the test above.
    const persistOverrides = vi.fn(async () => {});
    render(
      <OptionsApp
        loadOverrides={async () => ({ 'example.com': ['.ad-banner'] })}
        persistOverrides={persistOverrides}
      />,
    );
    await act(async () => {}); // flush the load promise
    const save = buttonByText('Save');
    expect(save.disabled).toBe(false);
    await act(async () => {
      save.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(persistOverrides).toHaveBeenCalledWith({ 'example.com': ['.ad-banner'] });
  });
});

describe('OptionsApp — frontmatter template (P2-3)', () => {
  const templateBox = () =>
    container.querySelector('textarea[aria-label="Frontmatter template"]') as HTMLTextAreaElement;

  function type(el: HTMLTextAreaElement, value: string) {
    act(() => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')!.set!.call(
        el,
        value,
      );
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  async function renderOptions() {
    render(<OptionsApp loadOverrides={async () => ({})} persistOverrides={async () => {}} />);
    await act(async () => {});
  }

  it('shows the default template and persists an edit', async () => {
    await renderOptions();
    expect(templateBox().value).toBe(DEFAULT_FRONTMATTER_TEMPLATE);

    type(templateBox(), '---\nauthor: "{{byline}}"\n---');
    // Saves are debounced (must-fix #3); leaving the box flushes at once.
    await act(async () => {
      templateBox().dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });

    expect(syncSet).toHaveBeenCalledWith({
      'page-to-markdown-settings': expect.objectContaining({
        frontmatterTemplate: '---\nauthor: "{{byline}}"\n---',
      }),
    });
  });

  it('surfaces a validation error for an unfenced template', async () => {
    await renderOptions();
    type(templateBox(), 'title: "{{title}}"');
    expect(container.textContent).toContain('must start and end with a line containing only ---');
  });

  it('surfaces a validation error for an unknown placeholder', async () => {
    await renderOptions();
    type(templateBox(), '---\nx: "{{author}}"\n---');
    expect(container.textContent).toContain('{{author}}');
  });
});
