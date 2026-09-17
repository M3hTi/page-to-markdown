/**
 * The runtime host grant batch export needs (P3-1).
 *
 * `activeTab` only ever covers the tab the user just acted on, so scripting a
 * background tab needs a real host permission. It is requested at first use
 * rather than at install so the single-tab flow — which needs none of this —
 * never inherits a scary install prompt, and keeps working if the user says no.
 */
const ALL_URLS: chrome.permissions.Permissions = { origins: ['<all_urls>'] };

export function hasAllUrlsPermission(): Promise<boolean> {
  return new Promise((resolve) => {
    chrome.permissions.contains(ALL_URLS, (granted) => resolve(granted === true));
  });
}

/**
 * Resolves true once the grant is in place. Must be called straight from a
 * user gesture — Chrome rejects chrome.permissions.request otherwise.
 */
export function requestAllUrlsPermission(): Promise<boolean> {
  return new Promise((resolve) => {
    chrome.permissions.request(ALL_URLS, (granted) => {
      if (chrome.runtime.lastError) {
        console.error('Host permission request failed', chrome.runtime.lastError.message);
        resolve(false);
        return;
      }
      resolve(granted === true);
    });
  });
}
