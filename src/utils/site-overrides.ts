import type { SiteOverrides } from '@/types';
import { getSiteSelectorsForHostname } from '@/options/site-overrides-logic';

export const SITE_OVERRIDES_STORAGE_KEY = 'page-to-markdown-site-overrides';

export async function getSiteOverrides(): Promise<SiteOverrides> {
  const stored = await chrome.storage.sync.get(SITE_OVERRIDES_STORAGE_KEY);
  return (stored[SITE_OVERRIDES_STORAGE_KEY] as SiteOverrides | undefined) ?? {};
}

export async function setSiteOverrides(overrides: SiteOverrides): Promise<void> {
  await chrome.storage.sync.set({ [SITE_OVERRIDES_STORAGE_KEY]: overrides });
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
