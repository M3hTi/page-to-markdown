import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addSiteSelector,
  removeSiteSelector,
  SITE_OVERRIDES_STORAGE_KEY,
  siteSelectorsForUrl,
} from '@/utils/site-overrides';

// getSiteOverrides/setSiteOverrides stay untested (thin chrome.storage.sync
// wiring, matching useSettings.ts/useExtraction.ts precedent). This covers
// siteSelectorsForUrl's only real logic — the URL-parse fallback branches —
// proven by asserting loadOverrides is never even called for either, not
// just that the return happens to be [].
describe('siteSelectorsForUrl — parse-fallback branches (P2-1)', () => {
  it('resolves to [] without calling loadOverrides when the URL is undefined', async () => {
    const loadOverrides = vi.fn();
    const result = await siteSelectorsForUrl(undefined, loadOverrides);
    expect(result).toEqual([]);
    expect(loadOverrides).not.toHaveBeenCalled();
  });

  it('resolves to [] without calling loadOverrides when the URL is unparseable', async () => {
    const loadOverrides = vi.fn();
    const result = await siteSelectorsForUrl('not a url', loadOverrides);
    expect(result).toEqual([]);
    expect(loadOverrides).not.toHaveBeenCalled();
  });
});

describe('addSiteSelector / removeSiteSelector (picker step 3)', () => {
  let stored: Record<string, unknown>;
  let writes: number;

  beforeEach(() => {
    stored = { [SITE_OVERRIDES_STORAGE_KEY]: { 'a.com': ['.x'] } };
    writes = 0;
    vi.stubGlobal('chrome', {
      storage: {
        sync: {
          QUOTA_BYTES_PER_ITEM: 8192,
          get: async (key: string) => ({ [key]: stored[key] }),
          set: async (items: Record<string, unknown>) => {
            writes += 1;
            stored = { ...stored, ...items };
          },
        },
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const overrides = () => stored[SITE_OVERRIDES_STORAGE_KEY];

  it('reads, merges and writes the new selector', async () => {
    await expect(addSiteSelector('a.com', '.y')).resolves.toEqual({
      ok: true,
      overrides: { 'a.com': ['.x', '.y'] },
    });
    expect(overrides()).toEqual({ 'a.com': ['.x', '.y'] });
  });

  it('works when nothing is stored yet', async () => {
    stored = {};
    await addSiteSelector('a.com', '.y');
    expect(overrides()).toEqual({ 'a.com': ['.y'] });
  });

  it('writes nothing when the add is rejected', async () => {
    await expect(addSiteSelector('a.com', '.x')).resolves.toEqual({ ok: false, reason: 'duplicate' });
    await expect(addSiteSelector('https://a.com', '.y')).resolves.toEqual({ ok: false, reason: 'invalid' });
    expect(writes).toBe(0);
  });

  it('checks the quota against chrome.storage.sync.QUOTA_BYTES_PER_ITEM', async () => {
    (chrome.storage.sync as { QUOTA_BYTES_PER_ITEM: number }).QUOTA_BYTES_PER_ITEM = 10;
    await expect(addSiteSelector('a.com', '.y')).resolves.toEqual({ ok: false, reason: 'quota' });
    expect(writes).toBe(0);
  });

  it('removes a selector (undo), dropping the host when it was the last', async () => {
    await removeSiteSelector('a.com', '.x');
    expect(overrides()).toEqual({});
  });

  it('writes nothing when the selector to remove is not there', async () => {
    await removeSiteSelector('a.com', '.missing');
    expect(writes).toBe(0);
  });
});
