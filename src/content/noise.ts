// Targeted safety net for boilerplate Readability does NOT reliably strip on
// its own — cookie/GDPR consent bars, ad slots, newsletter signup forms.
//
// Matched by EXACT class/id token ([class~="..."]), never substring
// ([class*="..."]). Substring matching was the #3 bug: it deleted innocent
// content whose class merely CONTAINS a stem — a cooking blog's "cookie-recipe",
// an article's "advertising-history", a "newsletter-archive". Exact-token
// matching only fires on the whole compound, so those survive while
// "cookie-consent" is still removed.
//
// To suppress an exotic banner that leaks through, add its exact class/id token
// here — normally a specific compound (e.g. "cookie-consent-banner"), NEVER a
// bare stem ("cookie", "ad", "advert"), which collide with content (shadow,
// gradient, padding, address, header…). The one exception is a token that is
// itself collision-free — e.g. "gdpr", which never appears innocently in
// article content — so the bare "gdpr" entry below is deliberate and safe.
//
// Because [class~=] / [id~=] match a WHOLE token (not a substring), a banner
// whose only class is a longer compound like "cookie-consent-banner" is NOT
// caught by "cookie-consent" — so common longer forms are listed explicitly.
// This is a targeted net, not exhaustive; Readability is the backstop for
// exotic variants (e.g. Google Publisher Tag's dynamic "div-gpt-ad-…" ids).
const NOISE_CLASS_TOKENS = [
  // Cookie / GDPR consent UI (standalone tokens + common longer compounds)
  'cookie-consent',
  'cookie-consent-banner',
  'cookie-consent-container',
  'cookie-banner',
  'cookie-bar',
  'cookie-notice',
  'cookie-notice-container',
  'cookie-notification',
  'cookie-policy',
  'cookie-settings',
  'cookie-preferences',
  'cookie-law',
  'cookie-law-info-bar', // WP "GDPR Cookie Consent" plugin uses this exact id
  'gdpr', // deliberate bare-token exception: collision-free, never innocent content
  'gdpr-banner',
  'consent-banner',
  // Consent-management platform vendors (collision-free; CMPs often use these
  // as ids, e.g. #onetrust-banner-sdk — hence the [id~=] expansion below)
  'onetrust-banner-sdk',
  'onetrust-consent-sdk',
  'osano-cm-window',
  // Newsletter / subscription signup
  'newsletter-signup',
  'newsletter-form',
  'newsletter-subscribe',
  'newsletter-subscription',
  'newsletter-cta',
  // Ad slots — specific tokens only; never bare "ad"/"advert", which collide
  // with shadow, gradient, header, padding, address…
  'advertisement',
  'ad-slot',
  'ad-banner',
  'ad-container',
  'ad-unit',
  'adsbygoogle',
  'google-ad',
];

// Element/role selectors are safe as-is (not substring class matches): nav /
// footer / aside chrome, the ARIA banner landmark (masthead) and open modals.
// The compound tokens above are expanded to exact-token class AND id selectors.
export const NOISE_SELECTORS = [
  'nav',
  'footer',
  'aside',
  '[role="banner"]',
  '[aria-modal="true"]',
  ...NOISE_CLASS_TOKENS.flatMap((token) => [`[class~="${token}"]`, `[id~="${token}"]`]),
];
