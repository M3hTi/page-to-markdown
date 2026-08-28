import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { OptionsApp } from '@/options/OptionsApp';
import type { SiteOverrides } from '@/types';

// Render with the already-installed react-dom (no RTL), matching
// hostname-card.test.tsx / settings-panel.test.tsx.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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
  it('persists nothing when Save is clicked before the initial load resolves', () => {
    const persistOverrides = vi.fn(async () => {});
    // A loader that never resolves keeps the component in its pre-loaded state.
    render(
      <OptionsApp
        loadOverrides={() => new Promise<SiteOverrides>(() => {})}
        persistOverrides={persistOverrides}
      />,
    );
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
    vi.stubGlobal('chrome', { storage: { sync: { QUOTA_BYTES_PER_ITEM: 8192 } } });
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
