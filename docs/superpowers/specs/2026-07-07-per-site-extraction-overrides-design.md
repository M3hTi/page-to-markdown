# Per-site extraction overrides — design

Status: approved (brainstorming); revised twice during written-spec review (duplicate-hostname handling, selector semantics, hostname normalization/format validation)
Roadmap ref: `page-to-markdown-v2-roadmap-prompt.md` P2-1 (Phase 2, first sub-project)

## Scope

A user-authored, per-hostname list of CSS selectors that get removed from the
page clone before Readability runs — the same mechanism as the built-in
`NOISE_SELECTORS` in `src/content/extract.ts`, scoped to one site and stored
locally. Ships with an empty default; no bundled site database (that's a
maintenance treadmill the roadmap explicitly rejects).

**Non-goal:** selection-mode capture is untouched. `extractSelection()` never
runs Readability or the noise-removal pass today, and per-site overrides are
specifically pre-Readability cleanup — extending them to selections is scope
the roadmap didn't ask for.

## Data model & storage

```ts
type SiteOverrides = Record<string, string[]>; // hostname -> selectors
```

Example: `{ "example.com": ["aside.related", ".newsletter-inline"] }`.

- Stored under its own new `chrome.storage.sync` key,
  `page-to-markdown-site-overrides` — separate from the existing six-toggle
  settings key (`page-to-markdown-settings`), since this dataset's size is
  user-controlled and needs its own quota guard.
- **Hostname matching is exact only** (`location.hostname === storedKey`,
  byte for byte). No www-stripping, no subdomain wildcards. This matches the
  established precedent in `extract.ts`'s `NOISE_CLASS_TOKENS`, which
  deliberately moved from substring to exact-token matching after a real bug
  (a "cookie-recipe" class getting caught by a bare "cookie" filter). A user
  who needs both `example.com` and `www.example.com` adds two entries — this
  is their own list, not a shared database, so the duplication cost is low
  and the collision risk of any fuzzy matching is avoided entirely.
- **Stored keys are normalized** (trimmed, lowercased) at save time —
  `location.hostname` is always lowercase per the URL spec, so normalizing
  on write is what makes the read-side exact match actually reliable
  regardless of how the user typed it (`Example.com` and `example.com` must
  end up as the same stored key, not two that silently both "match" the same
  page at runtime). **Only bare hostnames are accepted as input** — a value
  containing a scheme, path, port, userinfo, query, or fragment (e.g. pasting
  a full URL) is rejected at save time rather than silently mangled into a
  key that could never match anything. See Save flow.
- **Quota guard:** before saving, compute the UTF-8 byte size of the
  serialized map (`new TextEncoder().encode(JSON.stringify(overrides)).length`)
  and compare against `chrome.storage.sync.QUOTA_BYTES_PER_ITEM` (the real
  Chrome constant, 8192 bytes). Reject the save with an inline error if it
  would exceed the limit. No silent truncation.

## Options page

New manifest entry:

```ts
options_ui: {
  page: 'src/options/index.html',
  open_in_tab: true,
}
```

Opens as a full tab (not the small embedded overlay) since this is a real
CRUD form. **No new permission** — options pages don't require one, so this
has zero impact on the permission-minimalism ground rule.

Discoverability: a "Manage per-site overrides →" link in the popup's
Settings card calls `chrome.runtime.openOptionsPage()`. Most users never find
the right-click "Options" menu Chrome provides automatically, so this is
worth the one extra line in the popup.

### Layout

One card per hostname: a text input for the hostname, a textarea for its
selectors (**one per line**, not comma-separated — easiest to paste/edit a
block at once), and a remove button. An "Add hostname" action appends a new
empty card. Adding a hostname that already exists focuses the existing card
instead of creating a second one at add-time — but a hostname *field* can
still be hand-edited into collision with another card, so collision is
caught at save time (below), not prevented purely by the add-time UX.

### Save flow

One page-level **Save** button (not per-field auto-save — text editing needs
an explicit commit point so validation and quota errors don't surface
mid-typing). All checks run in one pass and **every applicable error is
surfaced together**, not gated one-at-a-time — a user with two problems fixes
both before re-clicking Save, instead of playing whack-a-mole:

0. Drop any card that is **wholly empty** (blank hostname *and* blank
   selectors textarea) before any validation runs — this is just an unfilled
   "Add hostname" row, not an error. A card with a blank hostname but
   non-blank selectors is *not* dropped here — that's a real mistake (rules
   with no site to apply them to) and falls through to step 2 as a normal
   validation failure.
1. Normalize each remaining card's hostname (`normalizeHostname`: trim,
   lowercase).
2. Validate each normalized hostname is a **bare hostname, not a URL**
   (`isBareHostname`): rejects a leading scheme (`https://`), a path, a
   port, userinfo, a query string, or a fragment. Implemented by delegating
   to the platform's own URL parser (`new URL('http://' + normalized)`, then
   confirming `.hostname` round-trips exactly and nothing else — no path
   beyond `/`, no port, no credentials, no search, no hash — is populated)
   rather than a hand-rolled regex, the same "delegate to the browser"
   approach "Selector semantics" takes below. Invalid hostname fields are
   flagged inline (e.g. "https://example.com" or "example.com/path" isn't a
   valid entry); save blocked.
3. Parse each textarea: split on newlines, trim each line, drop blanks.
4. Check for duplicate hostnames **using the normalized values from step 1**
   — this is what catches case-only duplicates too (`Example.com` and
   `example.com` normalize to the same key). Any hostname that appears on
   more than one card is a **save-blocking validation error**: every
   conflicting card is highlighted inline (e.g. "example.com" appears twice —
   remove or rename one). This was originally spec'd as silent last-write-wins
   object-key semantics, which is a silent-data-loss footgun — a user could
   lose an entire card's selector list with no indication anything happened.
   Blocking is consistent with how invalid hostnames, invalid selectors, and
   quota overage are already handled, so it's not a new interaction pattern.
5. Validate every parsed selector via a try/catch probe
   (`document.createElement('div').querySelector(selector)` wrapped in
   try/catch — see "Selector semantics" below for exactly what this does and
   doesn't reject). Invalid lines are flagged inline with an error.
6. If hostnames are bare and unique and all selectors valid, compute the
   byte size and check the quota (above). If it exceeds the limit, show an
   inline error naming the overage.
7. **Only if steps 1–6 all pass** (on whatever remains after step 0's drop),
   persist the whole map — keyed by the
   normalized hostnames from step 1 — to `chrome.storage.sync` and show a
   single success toast. Nothing is ever partially saved.

### Selector semantics

Per-site overrides accept **any selector the browser's native
`querySelector` accepts — the extension maintains no compatibility layer or
allow-list of its own.** Whatever `document.createElement('div').querySelector(selector)`
does is authoritative: throws → rejected at save time; doesn't throw →
accepted, whether or not it happens to match anything in a given page. This
resolves the ambiguous cases directly:

- **Modern relational/structural selectors** (`:has(.advertisement)`,
  `body > div:nth-child(3)`, arbitrary combinators) are fully supported with
  no special casing — these are the user's own rules, and restricting their
  expressive power isn't this extension's job.
- **Pseudo-elements** (`::before`, `::after`) are expected to be rejected —
  but *as a side effect of the browser's own behavior*, not extension code.
  The DOM Selectors API spec disallows pseudo-elements in
  `querySelector`/`querySelectorAll` and throws a SyntaxError for them, so
  the existing try/catch probe already catches this for free. Adding an
  explicit pseudo-element deny-list would be *more* code to reproduce
  behavior the browser already gives us — skipped on that basis.
  **Verify during implementation**, not assumed here: confirm jsdom's
  selector engine throws for `::before` the same way real Chrome does, since
  the unit test for `isValidSelector` runs under jsdom while the actual
  validation runs in the options page's real DOM — selector-engine edge
  cases can diverge between engines, and this spec doesn't have enough
  certainty to assert they don't.
- **Root-level selectors** (`html`, `body`) are allowed, deliberately
  unguarded. If a user's own selector removes the entire document, extraction
  degrades to the extraction pipeline's existing "no readable content found"
  path (`ExtractionFailure`) — that's not a new failure mode, just an
  existing one reached by a different route. Adding a guard against it would
  be a foot-gun protection nobody asked for. This is a different kind of risk
  than the duplicate-hostname case above: a self-destructive selector only
  ever harms the person who wrote it and is caught immediately (an empty
  result on their own test run), whereas silent duplicate-hostname
  overwriting could discard a card's data with no feedback at all — that
  asymmetry is why one gets a save-blocking guard and the other doesn't.

## Extraction pipeline integration

The popup already resolves the active tab (`useActiveTab`). Before
injecting, it computes `new URL(tab.url).hostname`, reads the overrides map
from storage, and looks up `overrides[hostname] ?? []`. That array threads
through the existing two-step injection as a new argument:

```ts
// src/content/extract.ts
function extractPage(mode: CaptureMode = 'whole-page', siteSelectors: string[] = []): ExtractionResult
```

`siteSelectors` merges into the same noise-removal loop as the built-in
`NOISE_SELECTORS`, with the same per-selector try/catch ("an exotic selector
failure must not abort extraction") as defense-in-depth — a malformed
selector that somehow slipped past options-page validation (e.g. synced from
an older extension version that validated differently) still can't crash
extraction. This only touches the whole-page branch of `extractPage`;
`extractSelection()` is unchanged.

The exposed bridge function's type signature
(`window.__pageToMarkdownExtract`) and the `func` injection's `args` array in
`useExtraction.ts`'s `runInjection` both gain the new parameter.

## Error handling / edge cases

| Condition | Behavior |
|---|---|
| Hostname field contains a scheme, path, port, userinfo, query, or fragment (e.g. a pasted full URL) | Rejected inline at save time — not a bare hostname, so it could never match `location.hostname` anyway. See Save flow step 2. |
| Two hostname fields differ only by case or surrounding whitespace (e.g. `Example.com` vs `example.com `) | Not treated as distinct — both normalize (trim + lowercase) to the same stored key, so this hits the duplicate-hostname check below rather than silently creating two entries that would both match the same page at runtime. |
| Two or more cards share the same hostname after normalization (trim + lowercase) at save time | **Save-blocking validation error**: every conflicting card highlighted inline. Nothing is saved until resolved — prevents the silent last-write-wins data loss an earlier draft of this spec allowed. |
| Selector fails to parse (`querySelector` throws) at save time | Inline error on that line; save blocked until fixed or the line is removed. Pseudo-elements (`::before`, etc.) are expected to land here via the browser's own throwing behavior — see "Selector semantics". |
| A selector parses but matches nothing on a given page (e.g. `html`, or anything simply absent from that page) | Accepted — not an error. A no-op removal is indistinguishable from "nothing to remove here" and is not the extension's business to flag. |
| Overrides map would exceed 8192 bytes | Inline error stating the overage; save blocked. |
| A card is wholly empty (blank hostname *and* blank selectors) | Silently dropped before validation — an unfilled "Add hostname" row, not an error. See Save flow step 0. |
| A card has a blank hostname but non-blank selectors | **Not** silently dropped — `isBareHostname('')` is false, so this is a real save-blocking validation error like any other invalid hostname. |
| Whitespace-only or blank lines in a selector textarea | Filtered out during parsing; never stored. |
| A stored selector somehow fails at extraction time despite save-time validation | Per-selector try/catch skips it silently, matching the existing built-in-selector behavior; extraction continues. |
| Active tab has no override entry for its hostname | `overrides[hostname] ?? []` — behaves exactly as today (empty array is a no-op merge). |

## Testing plan (RED-first)

Pure functions, following the `selection-logic.ts` pattern — no React, no
DOM rendering, just decisions:

- `parseSelectorsInput(text: string): string[]` — split/trim/drop-blank.
- `isValidSelector(selector: string): boolean` — try/catch probe. Include a
  case for a pseudo-element (`::before`) asserting it's rejected — this is
  the empirical check that confirms the "browser throws for us" assumption
  actually holds under jsdom, not just in real Chrome.
- `normalizeHostname(input: string): string` — trims and lowercases; test
  that leading/trailing whitespace and mixed case both collapse to the same
  value.
- `isBareHostname(hostname: string): boolean` — accepts `example.com`;
  rejects `https://example.com`, `example.com/path`, `example.com:8080`,
  `user@example.com`, and an empty string.
- `findDuplicateHostnames(entries: Array<{ hostname: string }>): string[]` (or
  equivalent) — pure function backing the save-blocking duplicate check.
  Test on **normalized** input so a case-only collision (`Example.com` vs
  `example.com`) is caught, not just byte-identical duplicates.
- `overridesByteSize(overrides: SiteOverrides): number` and
  `exceedsQuota(overrides: SiteOverrides): boolean`.
- Hostname lookup: `overrides[hostname] ?? []` is simple enough it may not
  need its own unit beyond a direct test at the call site.
- `mergeNoiseSelectors(builtIn: string[], siteSpecific: string[]): string[]`
  (or the loop in `extract.ts` extended directly, tested via the existing
  extraction-pipeline test file's pattern).

Component tests (jsdom + react-dom, matching `settings-panel.test.tsx` /
`capture-actions.test.tsx`): add/remove hostname rows, Save blocked on a
non-bare hostname (e.g. a pasted URL) with the inline error shown, Save
blocked on an invalid selector, Save blocked on a duplicate hostname
(including a case-only duplicate) with both cards highlighted, Save
succeeding and persisting normalized/unique input.

**Regression guard:** whole-page extraction with an empty (or absent)
overrides map produces byte-identical output to today's behavior — pinned
the same way the #19/#21 identity tests pinned the selection and
auto-generate pipelines.

## Open items deferred to planning, not blocking this spec

- Exact CRXJS wiring for a second HTML entry (`src/options/index.html` +
  `src/options/main.tsx`) mirroring the existing popup entry — a build
  mechanics detail to confirm during implementation, not a design decision.
- Exact shadcn-style component reuse (Textarea/Button/Card already exist in
  `src/popup/components/ui/`; whether the options page imports them directly
  or the popup's `ui/` folder gets promoted to a shared location is an
  implementation-time call, not a behavior decision).
