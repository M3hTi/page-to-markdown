const RESTRICTED_SCHEMES = /^(chrome|chrome-extension|chrome-untrusted|edge|about|devtools|view-source|moz-extension|opera|brave|vivaldi):/i;

const WEB_STORE_PREFIXES = [
  'https://chrome.google.com/webstore',
  'https://chromewebstore.google.com',
];

/** Pages where script injection is forbidden, so Generate must be disabled. */
export function isRestrictedUrl(url: string | undefined | null): boolean {
  if (!url) return true;
  if (RESTRICTED_SCHEMES.test(url)) return true;
  return WEB_STORE_PREFIXES.some((prefix) => url.startsWith(prefix));
}
