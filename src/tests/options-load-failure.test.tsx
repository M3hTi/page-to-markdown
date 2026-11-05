import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { OptionsApp } from '@/options/OptionsApp';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('chrome', {
    storage: {
      sync: { QUOTA_BYTES_PER_ITEM: 8192, get: async () => ({}), set: vi.fn(async () => {}) },
      onChanged: { addListener: () => {}, removeListener: () => {} },
    },
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const buttonByText = (text: string) =>
  Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.includes(text),
  ) as HTMLButtonElement;

describe('OptionsApp — a failed overrides load never unlocks Save (#6)', () => {
  // A failed read used to unlock the page over an empty list; Save then wrote {}
  // and deleted every stored rule.
  it('keeps Save and Add disabled, persists nothing, and says the load failed', async () => {
    const persistOverrides = vi.fn(async () => {});
    act(() =>
      root.render(
        <OptionsApp
          loadOverrides={() => Promise.reject(new Error('storage unavailable'))}
          persistOverrides={persistOverrides}
        />,
      ),
    );
    await act(async () => {});

    const save = buttonByText('Save');
    expect(save.disabled).toBe(true);
    expect(buttonByText('Add hostname').disabled).toBe(true);
    act(() => {
      save.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(persistOverrides).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "Couldn't load your site overrides",
    );
  });
});
