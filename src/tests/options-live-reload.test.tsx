import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { OptionsApp } from '@/options/OptionsApp';
import { SITE_OVERRIDES_STORAGE_KEY } from '@/utils/site-overrides';
import type { SiteOverrides } from '@/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Review finding #5 / picker spec §6: the options page read the overrides once
// and never again, so a second options tab (or, later, the page picker) could
// change them and this tab's next Save would silently overwrite that change.

type ChangeListener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => void;

let container: HTMLElement;
let root: Root;
let listeners: ChangeListener[];

beforeEach(() => {
  listeners = [];
  vi.stubGlobal('chrome', {
    storage: {
      sync: { QUOTA_BYTES_PER_ITEM: 8192, get: async () => ({}), set: vi.fn(async () => {}) },
      onChanged: {
        addListener: (l: ChangeListener) => listeners.push(l),
        removeListener: (l: ChangeListener) => {
          listeners = listeners.filter((x) => x !== l);
        },
      },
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
});

/** What Chrome does after any context writes the overrides key. */
async function changedElsewhere(newValue: SiteOverrides, area = 'sync') {
  await act(async () => {
    for (const l of listeners) l({ [SITE_OVERRIDES_STORAGE_KEY]: { newValue } }, area);
  });
}

async function renderOptions(
  initial: SiteOverrides = { 'example.com': ['.ad'] },
  persistOverrides: (o: SiteOverrides) => Promise<void> = async () => {},
) {
  act(() =>
    root.render(<OptionsApp loadOverrides={async () => initial} persistOverrides={persistOverrides} />),
  );
  await act(async () => {});
}

const hostnames = () =>
  Array.from(container.querySelectorAll<HTMLInputElement>('input[aria-label="Hostname"]')).map(
    (i) => i.value,
  );
const selectorBoxes = () =>
  Array.from(container.querySelectorAll<HTMLTextAreaElement>('textarea[aria-label="Selectors"]'));
const banner = () =>
  Array.from(container.querySelectorAll('[role="alert"]')).find((el) =>
    el.textContent?.includes('changed somewhere else'),
  );
const buttonByText = (text: string) =>
  Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.includes(text),
  ) as HTMLButtonElement;

function typeSelectors(box: HTMLTextAreaElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')!.set!.call(box, value);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function beforeUnloadPrevented(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('OptionsApp — overrides changed somewhere else (§6, review #5)', () => {
  it('with no unsaved edits, reloads the rules silently', async () => {
    await renderOptions();
    expect(hostnames()).toEqual(['example.com']);

    await changedElsewhere({ 'example.com': ['.ad'], 'news.example.org': ['aside.related'] });

    expect(hostnames()).toEqual(['example.com', 'news.example.org']);
    expect(selectorBoxes()[1].value).toBe('aside.related');
    expect(banner()).toBeUndefined();
  });

  it('ignores changes to other storage areas and keys', async () => {
    await renderOptions();
    await changedElsewhere({ 'other.com': [] }, 'local');
    expect(hostnames()).toEqual(['example.com']);
  });

  it('with unsaved edits, keeps them and shows the banner instead; Load latest replaces them', async () => {
    await renderOptions();
    typeSelectors(selectorBoxes()[0], '.ad\n.my-unsaved-edit');

    await changedElsewhere({ 'example.com': ['.ad'], 'picked.com': ['.junk'] });

    expect(selectorBoxes()[0].value).toBe('.ad\n.my-unsaved-edit'); // edits kept
    expect(hostnames()).toEqual(['example.com']);
    expect(banner()?.textContent).toContain('changed somewhere else');

    act(() => {
      buttonByText('Load latest').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(hostnames()).toEqual(['example.com', 'picked.com']);
    expect(selectorBoxes()[0].value).toBe('.ad');
    expect(banner()).toBeUndefined();
    expect(beforeUnloadPrevented()).toBe(false); // the loaded state is clean
  });

  it("this page's own Save does not raise the banner", async () => {
    let stored: SiteOverrides = {};
    await renderOptions({ 'example.com': ['.ad'] }, async (o) => {
      stored = o;
      // Chrome may fire onChanged before set() resolves, i.e. while this page
      // still counts its edits as unsaved. That must not read as "elsewhere".
      for (const l of listeners) l({ [SITE_OVERRIDES_STORAGE_KEY]: { newValue: o } }, 'sync');
    });
    typeSelectors(selectorBoxes()[0], '.ad\n.new');
    await act(async () => {
      buttonByText('Save').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(stored).toEqual({ 'example.com': ['.ad', '.new'] });
    expect(banner()).toBeUndefined();
    expect(selectorBoxes()[0].value).toBe('.ad\n.new');
  });
});

describe('OptionsApp — beforeunload warning while edits are unsaved (§6, review #5)', () => {
  it('warns only between an edit and a successful Save', async () => {
    await renderOptions();
    expect(beforeUnloadPrevented()).toBe(false);

    typeSelectors(selectorBoxes()[0], '.ad\n.edited');
    expect(beforeUnloadPrevented()).toBe(true);

    await act(async () => {
      buttonByText('Save').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(beforeUnloadPrevented()).toBe(false);
  });

  it('still warns when Save fails validation, because nothing was stored', async () => {
    await renderOptions();
    typeSelectors(selectorBoxes()[0], 'not a [valid selector');
    await act(async () => {
      buttonByText('Save').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(beforeUnloadPrevented()).toBe(true);
  });

  it('counts adding and removing a hostname as unsaved edits', async () => {
    await renderOptions();
    act(() => {
      container
        .querySelector('button[aria-label="Remove hostname"]')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(beforeUnloadPrevented()).toBe(true);
  });
});
