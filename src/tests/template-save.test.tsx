import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { OptionsApp } from '@/options/OptionsApp';
import { DEFAULT_FRONTMATTER_TEMPLATE } from '@/markdown/metadata';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// chrome.storage.sync allows 120 writes a minute; saving the template on every
// keystroke blows through that while typing and silently drops the last edits.

let container: HTMLElement;
let root: Root;
let syncSet: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  syncSet = vi.fn(async () => {});
  vi.stubGlobal('chrome', {
    storage: {
      sync: { QUOTA_BYTES_PER_ITEM: 8192, get: async () => ({}), set: syncSet },
      onChanged: { addListener: () => {}, removeListener: () => {} },
    },
  });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function renderOptions(): Promise<HTMLTextAreaElement> {
  act(() => root.render(<OptionsApp loadOverrides={async () => ({})} persistOverrides={async () => {}} />));
  await act(async () => {}); // settings + overrides loads resolve
  return container.querySelector('textarea[aria-label="Frontmatter template"]') as HTMLTextAreaElement;
}

const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')!.set!;

/** Types `suffix` one character at a time, 50 ms apart — a normal typing pace. */
function typeSlowly(textarea: HTMLTextAreaElement, suffix: string): string {
  let value = textarea.value;
  for (const char of suffix) {
    value = value.replace(/\n---$/, `${char}\n---`); // keep the closing fence last
    act(() => {
      setter.call(textarea, value);
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => {
      vi.advanceTimersByTime(50);
    });
  }
  return value;
}

const writtenTemplates = () =>
  syncSet.mock.calls.map(
    ([items]) => (items as Record<string, { frontmatterTemplate: string }>)['page-to-markdown-settings'].frontmatterTemplate,
  );

describe('Frontmatter template save is debounced (must-fix #3)', () => {
  it('fast typing produces exactly one write, with the final text, ~500 ms after the last key', async () => {
    const textarea = await renderOptions();
    expect(textarea.value).toBe(DEFAULT_FRONTMATTER_TEMPLATE);
    const final = typeSlowly(textarea, 'tags');

    expect(syncSet).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(writtenTemplates()).toEqual([final]);
  });

  it('blur flushes the pending edit immediately, and nothing is written again afterwards', async () => {
    const textarea = await renderOptions();
    const final = typeSlowly(textarea, 'xyz');

    await act(async () => {
      textarea.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(writtenTemplates()).toEqual([final]);

    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(syncSet).toHaveBeenCalledTimes(1);
  });

  it('pagehide flushes the pending edit, so closing the tab never loses it', async () => {
    const textarea = await renderOptions();
    const final = typeSlowly(textarea, 'ab');

    await act(async () => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(writtenTemplates()).toEqual([final]);
  });

  it('shows a storage write failure in the page, not only in the console', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    syncSet.mockRejectedValue(new Error('MAX_WRITE_OPERATIONS_PER_MINUTE quota exceeded'));
    const textarea = await renderOptions();
    typeSlowly(textarea, 'q');

    await act(async () => {
      textarea.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("Couldn't save the template");
    expect(alert?.textContent).toContain('MAX_WRITE_OPERATIONS_PER_MINUTE');
  });
});
