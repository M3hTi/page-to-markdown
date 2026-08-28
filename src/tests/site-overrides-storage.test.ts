import { describe, expect, it, vi } from 'vitest';
import { siteSelectorsForUrl } from '@/utils/site-overrides';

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
