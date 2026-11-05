import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { toast } from 'sonner';
import { Popup } from '@/popup/Popup';

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn(), loading: vi.fn(), dismiss: vi.fn() },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Drives the real popup Download button with chrome.downloads stubbed, and
// records the exact options every chrome.downloads.download call receives.

const ARTICLE = `
  <p>${'Closures capture the variables of their enclosing scope. '.repeat(6)}</p>
  <p><img src="https://cdn.example.com/img/hero.jpg" alt="Hero"></p>
  <p><img src="https://cdn.example.com/a/photo.png" alt="A"></p>
  <p><img src="https://cdn.example.com/b/photo.png" alt="B"></p>
  <p><img src="https://cdn.example.com/img/hero.jpg" alt="Hero again"></p>`;

/** Chrome reports OS-native absolute paths; on Windows, backslash-separated. */
const WIN = (path: string) => `C:\\Users\\me\\Downloads\\${path.replace(/\//g, '\\')}`;

interface Recorded {
  url: string;
  filename?: string;
  saveAs?: boolean;
}

let container: HTMLElement;
let root: Root;
let calls: Recorded[];
let blobs: Map<string, Blob>;
/** Where the stubbed Chrome "saves" a download, from the filename it was asked for. */
let savePath: (requested: Recorded) => string;

function stubChrome(storedSettings: Record<string, unknown>) {
  calls = [];
  blobs = new Map();
  savePath = (r) => WIN(r.filename ?? '');
  const listeners: Array<(d: unknown) => void> = [];
  const saved = new Map<number, string>();
  let nextId = 1;
  let blobN = 0;
  vi.stubGlobal('URL', Object.assign(URL, {
    createObjectURL: (blob: Blob) => {
      const url = `blob:chrome-extension://abc/${(blobN += 1)}`;
      blobs.set(url, blob);
      return url;
    },
    revokeObjectURL: () => {},
  }));
  vi.stubGlobal('chrome', {
    tabs: { query: async () => [{ id: 7, url: 'https://example.com/post' }] },
    scripting: {
      executeScript: async (opts: { files?: string[]; args?: unknown[] }) => {
        if (opts.files) return [];
        if (opts.args) {
          return [{ result: { ok: true, title: 'Understanding Closures', byline: null,
            url: 'https://example.com/post', html: ARTICLE, textLength: 400 } }];
        }
        return [{ result: false }];
      },
    },
    storage: {
      sync: { get: async () => ({ 'page-to-markdown-settings': storedSettings }), set: async () => {} },
      session: { get: async () => ({}), remove: async () => {} },
    },
    action: { setBadgeText: async () => {} },
    runtime: { openOptionsPage: () => {}, lastError: undefined },
    downloads: {
      download: (opts: Recorded, cb: (id: number) => void) => {
        calls.push({ ...opts });
        const id = nextId++;
        saved.set(id, savePath(opts));
        cb(id);
        // Chrome settles the download asynchronously.
        setTimeout(() => listeners.forEach((l) => l({ id, state: { current: 'complete' } })), 0);
      },
      search: (q: { id: number }, cb: (items: Array<{ filename: string }>) => void) =>
        cb([{ filename: saved.get(q.id) ?? '' }]),
      onChanged: {
        addListener: (l: (d: unknown) => void) => listeners.push(l),
        removeListener: () => {},
      },
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

/** Drains microtasks AND the 0 ms timers the stub settles downloads on. */
async function flush(n = 10) {
  for (let i = 0; i < n; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function openAndDownload() {
  act(() => root.render(<Popup />));
  await flush();
  const button = Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.includes('Download'),
  ) as HTMLButtonElement;
  act(() => {
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await flush(20);
}

const markdownWritten = () => {
  const md = calls.find((c) => c.filename?.endsWith('.md'))!;
  // jsdom's Blob has no .text(); FileReader it is.
  return new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsText(blobs.get(md.url)!);
  });
};

describe('Popup Download — every chrome.downloads.download call gets its planned filename', () => {
  it('images on: the .md and every image are asked for under <slug>/', async () => {
    stubChrome({ downloadImages: true, preserveImages: true, includeToc: false });
    await openAndDownload();
    expect(calls.map((c) => c.filename)).toEqual([
      'understanding-closures/assets/01-hero.jpg',
      'understanding-closures/assets/02-photo.png',
      'understanding-closures/assets/03-photo.png',
      'understanding-closures/understanding-closures.md',
    ]);
    expect(calls.every((c) => c.saveAs === false)).toBe(true);
    const md = await markdownWritten();
    expect(md).toContain('![Hero](assets/01-hero.jpg)');
    expect(md).toContain('![B](assets/03-photo.png)');
  });

  it('images off: the .md is asked for by its title-based name, at the downloads root', async () => {
    stubChrome({ downloadImages: false, includeToc: false });
    await openAndDownload();
    expect(calls.map((c) => c.filename)).toEqual(['understanding-closures.md']);
  });

  it('an image Chrome saved somewhere else (another extension renamed it) keeps its absolute URL', async () => {
    stubChrome({ downloadImages: true, preserveImages: true, includeToc: false });
    // What the manual check saw: images land in Downloads/ under the URL's own name.
    savePath = (r) =>
      r.filename?.endsWith('.md') ? WIN('5f3c2a1e-uuid') : WIN(r.url.split('/').pop()!);
    await openAndDownload();

    const md = await markdownWritten();
    expect(md).not.toMatch(/\]\(assets\//); // no link may point at a file that isn't there
    expect(md).toContain('![Hero](https://cdn.example.com/img/hero.jpg)');
    expect(md).toContain('![B](https://cdn.example.com/b/photo.png)');
    // ...and the user is told, through the existing partial-failure toast.
    expect(toast.warning).toHaveBeenCalledWith(
      expect.stringContaining('3 of 3 images could not be saved'),
    );
  });
});
