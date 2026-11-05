import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { toast } from 'sonner';
import { Popup } from '@/popup/Popup';
import { startPicker } from '@/popup/hooks/useExtraction';

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn(), loading: vi.fn(), dismiss: vi.fn() },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Picker build step 8, minimal entry: startPicker(tabId) and the Settings-card
// link only. The popup injects content/picker.js, starts it with a second
// func injection (the extract.js pattern), and closes so the page is in view.

type Call = { target: { tabId: number }; files?: string[]; func?: () => unknown; args?: unknown[] };

let container: HTMLElement;
let root: Root;
let calls: Call[];
let failPickerInjection: boolean;
const pickerStart = vi.fn();

function stubChrome(url: string) {
  calls = [];
  vi.stubGlobal('chrome', {
    tabs: { query: async () => [{ id: 7, url }] },
    scripting: {
      executeScript: async (call: Call) => {
        calls.push(call);
        if (call.files?.includes('content/picker.js') && failPickerInjection) {
          throw new Error('Cannot access contents of the page');
        }
        // Run injected funcs here, standing in for the page (the selection
        // probe reads the selection; the picker call reaches start()).
        return [{ result: call.func && !call.args ? call.func() : undefined }];
      },
    },
    storage: {
      sync: { get: async () => ({ 'page-to-markdown-settings': { autoGenerate: false } }), set: async () => {} },
      session: { get: async () => ({}), remove: async () => {} },
    },
    action: { setBadgeText: async () => {} },
    runtime: { openOptionsPage: () => {} },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  failPickerInjection = false;
  (window as unknown as { __pageToMarkdownPicker: { start(): void } }).__pageToMarkdownPicker = {
    start: pickerStart,
  };
  vi.spyOn(window, 'close').mockImplementation(() => {});
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (window as { __pageToMarkdownPicker?: unknown }).__pageToMarkdownPicker;
});

async function openPopup() {
  act(() => root.render(<Popup />));
  for (let i = 0; i < 10; i += 1) await act(async () => {});
}
const pickLink = () =>
  Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.includes('Pick elements to remove'),
  ) as HTMLButtonElement | undefined;
async function clickPick() {
  await act(async () => {
    pickLink()!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  for (let i = 0; i < 5; i += 1) await act(async () => {});
}

describe('startPicker (picker step 8)', () => {
  it('injects content/picker.js, then starts it with a func injection, in that order', async () => {
    stubChrome('https://example.com/post');
    await startPicker(7);
    expect(calls.map((c) => c.files?.[0] ?? 'func')).toEqual(['content/picker.js', 'func']);
    expect(calls.every((c) => c.target.tabId === 7)).toBe(true);
    expect(pickerStart).toHaveBeenCalledTimes(1);
  });

  it('rejects when the page cannot be scripted, and never calls start()', async () => {
    stubChrome('https://example.com/post');
    failPickerInjection = true;
    await expect(startPicker(7)).rejects.toThrow('Cannot access contents of the page');
    expect(pickerStart).not.toHaveBeenCalled();
  });
});

describe('Settings-card link "Pick elements to remove →" (picker step 8)', () => {
  it('starts the picker on the active tab and closes the popup', async () => {
    stubChrome('https://example.com/post');
    await openPopup();
    expect(pickLink()?.textContent).toBe('Pick elements to remove →');
    await clickPick();
    expect(calls.some((c) => c.files?.includes('content/picker.js'))).toBe(true);
    expect(pickerStart).toHaveBeenCalledTimes(1);
    expect(window.close).toHaveBeenCalledTimes(1);
  });

  it('on an injection failure, says so and keeps the popup open', async () => {
    stubChrome('https://example.com/post');
    failPickerInjection = true;
    await openPopup();
    await clickPick();
    expect(toast.error).toHaveBeenCalledWith('Could not access page');
    expect(window.close).not.toHaveBeenCalled();
  });

  it('is not offered on a restricted page', async () => {
    stubChrome('chrome://extensions/');
    await openPopup();
    expect(container.textContent).toContain("This page can't be converted");
    expect(pickLink()).toBeUndefined();
  });
});
