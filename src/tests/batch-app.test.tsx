import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BatchApp } from '@/batch/BatchApp';

// Render with the already-installed react-dom (no RTL), matching
// options-app.test.tsx / hostname-card.test.tsx.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const executeScript = vi.fn();
const download = vi.fn();
let permissionsRequest: ReturnType<typeof vi.fn>;

let container: HTMLElement;
let root: Root;

function stubChrome(grantHostPermission: boolean) {
  permissionsRequest = vi.fn(
    (_perms: unknown, cb: (granted: boolean) => void) => void cb(grantHostPermission),
  );
  vi.stubGlobal('chrome', {
    runtime: {},
    storage: { sync: { get: async () => ({}), set: async () => {} } },
    scripting: { executeScript },
    downloads: { download },
    permissions: {
      request: permissionsRequest,
      contains: (_p: unknown, cb: (granted: boolean) => void) => cb(grantHostPermission),
    },
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  executeScript.mockReset();
  download.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function render(ui: ReactElement): void {
  act(() => void root.render(ui));
}

const tabs = [
  { id: 1, title: 'Closures', url: 'https://example.com/a' },
  { id: 2, title: 'Settings', url: 'chrome://settings' },
] as chrome.tabs.Tab[];

const exportButton = () =>
  Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.includes('Export'),
  ) as HTMLButtonElement;

async function renderBatch() {
  render(<BatchApp loadTabs={async () => tabs} />);
  await act(async () => {});
}

describe('BatchApp — host permission gate (P3-1)', () => {
  it('ACCEPTANCE: declining the runtime grant exports nothing and injects nothing', async () => {
    stubChrome(false);
    await renderBatch();

    await act(async () => {
      exportButton().dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(permissionsRequest).toHaveBeenCalledWith(
      { origins: ['<all_urls>'] },
      expect.any(Function),
    );
    // The gate is what stops it: no tab was scripted and no file was written.
    expect(executeScript).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
    expect(container.textContent).toContain('needs permission to read your open tabs');
    expect(container.textContent).toContain('single-tab converter in the popup is unaffected');
  });

  it('requests the grant only when the user actually starts an export', async () => {
    stubChrome(true);
    await renderBatch();
    expect(permissionsRequest).not.toHaveBeenCalled();
  });
});

describe('BatchApp — tab list (P3-1)', () => {
  it('lists only exportable tabs, selected by default', async () => {
    stubChrome(true);
    await renderBatch();

    const boxes = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
    );
    expect(boxes).toHaveLength(1); // chrome://settings is not exportable
    expect(boxes[0].checked).toBe(true);
    expect(container.textContent).toContain('Closures');
    expect(container.textContent).not.toContain('Settings');
    expect(exportButton().textContent).toContain('Export 1 tab');
  });

  it('disables Export when every tab is unchecked', async () => {
    stubChrome(true);
    await renderBatch();

    const box = container.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    act(() => {
      box.click();
    });

    expect(exportButton().disabled).toBe(true);
  });
});
