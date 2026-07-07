# Per-site extraction overrides — design

Status: approved (brainstorming), pending written-spec review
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
- **Hostname matching is exact only** (`location.hostname === key`, byte for
  byte). No www-stripping, no subdomain wildcards. This matches the
  established precedent in `extract.ts`'s `NOISE_CLASS_TOKENS`, which
  deliberately moved from substring to exact-token matching after a real bug
  (a "cookie-recipe" class getting caught by a bare "cookie" filter). A user
  who needs both `example.com` and `www.example.com` adds two entries — this
  is their own list, not a shared database, so the duplication cost is low
  and the collision risk of any fuzzy matching is avoided entirely.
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
instead of creating a duplicate key (duplicates are structurally impossible
in a `Record`, so this is purely a UX nicety, not a validation rule).

### Save flow

One page-level **Save** button (not per-field auto-save — text editing needs
an explicit commit point so validation and quota errors don't surface
mid-typing):

1. Parse each textarea: split on newlines, trim each line, drop blanks.
2. Validate every parsed selector via a try/catch probe
   (`document.createElement('div').querySelector(selector)` wrapped in
   try/catch). Invalid lines are flagged inline with an error; **nothing is
   saved while any selector is invalid**.
3. If all selectors validate, compute the byte size and check the quota
   (above). If it exceeds the limit, show an inline error naming the
   overage; do not save.
4. If both checks pass, persist the whole map to
   `chrome.storage.sync` and show a single success toast.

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
| Selector fails to parse (`querySelector` throws) at save time | Inline error on that line; save blocked until fixed or the line is removed. |
| Overrides map would exceed 8192 bytes | Inline error stating the overage; save blocked. |
| Empty hostname input | Ignored — a hostname is required to key the entry. |
| Whitespace-only or blank lines in a selector textarea | Filtered out during parsing; never stored. |
| A stored selector somehow fails at extraction time despite save-time validation | Per-selector try/catch skips it silently, matching the existing built-in-selector behavior; extraction continues. |
| Active tab has no override entry for its hostname | `overrides[hostname] ?? []` — behaves exactly as today (empty array is a no-op merge). |
| Editing a card's hostname field to match another existing card | No dedup UI — on Save, plain object-key semantics apply (the later card in iteration order overwrites the earlier one). Not worth special-casing for a self-inflicted, rare edit. |

## Testing plan (RED-first)

Pure functions, following the `selection-logic.ts` pattern — no React, no
DOM rendering, just decisions:

- `parseSelectorsInput(text: string): string[]` — split/trim/drop-blank.
- `isValidSelector(selector: string): boolean` — try/catch probe.
- `overridesByteSize(overrides: SiteOverrides): number` and
  `exceedsQuota(overrides: SiteOverrides): boolean`.
- Hostname lookup: `overrides[hostname] ?? []` is simple enough it may not
  need its own unit beyond a direct test at the call site.
- `mergeNoiseSelectors(builtIn: string[], siteSpecific: string[]): string[]`
  (or the loop in `extract.ts` extended directly, tested via the existing
  extraction-pipeline test file's pattern).

Component tests (jsdom + react-dom, matching `settings-panel.test.tsx` /
`capture-actions.test.tsx`): add/remove hostname rows, Save blocked on an
invalid selector with the inline error shown, Save succeeding and persisting
on valid input.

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
