import type { SiteOverrides } from '@/types';
import {
  getSiteSelectorsForHostname,
  withSelectorAdded,
  withSelectorRemoved,
  type AddSelectorResult,
} from '@/options/site-overrides-logic';

export const SITE_OVERRIDES_STORAGE_KEY = 'page-to-markdown-site-overrides';

export async function getSiteOverrides(): Promise<SiteOverrides> {
  const stored = await chrome.storage.sync.get(SITE_OVERRIDES_STORAGE_KEY);
  return (stored[SITE_OVERRIDES_STORAGE_KEY] as SiteOverrides | undefined) ?? {};
}

export async function setSiteOverrides(overrides: SiteOverrides): Promise<void> {
  await chrome.storage.sync.set({ [SITE_OVERRIDES_STORAGE_KEY]: overrides });
}

/** Read → pure merge → write, for the element picker. Nothing is written when
 * the add is rejected. */
export async function addSiteSelector(hostname: string, selector: string): Promise<AddSelectorResult> {
  const result = withSelectorAdded(
    await getSiteOverrides(),
    hostname,
    selector,
    chrome.storage.sync.QUOTA_BYTES_PER_ITEM,
  );
  if (result.ok) await setSiteOverrides(result.overrides);
  return result;
}

/** The picker's Undo. Skips the write when the selector is already gone. */
export async function removeSiteSelector(hostname: string, selector: string): Promise<void> {
  const current = await getSiteOverrides();
  const next = withSelectorRemoved(current, hostname, selector);
  if (next !== current) await setSiteOverrides(next);
}

/** Calls `listener` with the new map whenever any context writes the overrides
 * (another options tab, later the page picker). Returns the unsubscribe. */
export function onSiteOverridesChanged(listener: (overrides: SiteOverrides) => void): () => void {
  const handle = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== 'sync' || !(SITE_OVERRIDES_STORAGE_KEY in changes)) return;
    listener((changes[SITE_OVERRIDES_STORAGE_KEY].newValue as SiteOverrides | undefined) ?? {});
  };
  chrome.storage.onChanged.addListener(handle);
  return () => chrome.storage.onChanged.removeListener(handle);
}

/**
 * Resolves the site-specific selectors for a tab's URL, for the popup to
 * pass into extraction. A missing or unparseable URL (e.g. a restricted page
 * that never reaches this point anyway) resolves to no overrides, never a
 * throw, and never even reads storage. `loadOverrides` defaults to the real
 * getSiteOverrides; tests inject a mock to prove the fallback branches never
 * call it.
 */
export async function siteSelectorsForUrl(
  url: string | undefined,
  loadOverrides: () => Promise<SiteOverrides> = getSiteOverrides,
): Promise<string[]> {
  if (!url) return [];
  let hostname: string;
  try {
    hostname = new URL(url).hostname;
  } catch {
    return [];
  }
  const overrides = await loadOverrides();
  return getSiteSelectorsForHostname(overrides, hostname);
}
