# Element picker ("Remove parts of this page") — design & implementation plan

Status: draft, for review. Revision 2 (2026-11-05) adds the extraction-time
safety check (§5a), drops the structural fallback (§5, decision note), makes
constructable stylesheets the primary styling (§8), and softens the
event-blocking claim (§8).
Builds on: `2026-07-07-per-site-extraction-overrides-design.md` (P2-1)

## 1. Problem

Per-site overrides (P2-1) let a user remove junk from a site's export, but only
by typing CSS selectors into a textarea on the options page. Most people do not
know what a class or an id is, and even people who do must open DevTools, find
the element, and copy its selector by hand. The textarea also asks for the
exact hostname, so a user who types `example.com` for a page served from
`www.example.com` gets a rule that silently never runs.

## 2. Goal

Let the user point at the unwanted part of the page, see what will be removed,
and confirm with one button. The extension writes the selector and the exact
hostname for them. Nobody has to see a selector unless they want to.

Success looks like:

- A user who has never heard of CSS removes a "Related articles" sidebar from a
  site's exports in under 30 seconds, without opening the options page.
- The rule still works on the next article on the same site (other pages, same
  layout).
- The saved rule appears in the options page textarea for that hostname, the
  same as a typed rule, and can be edited or deleted there.

### Non-goals (v1)

- **Picking from the options page.** The options tab has no access to other
  tabs without the optional `<all_urls>` grant, and the user would also have
  to choose a tab. The popup entry point covers the need with zero new
  permissions. Revisit if users ask for it.
- **"Keep only this part" rules** (a content-root selector). That is a new
  extraction mode, not a new way to fill the existing field.
- **Editing the generated selector in the page panel.** The options page is the
  place for hand edits. The panel shows the selector read-only under
  "Advanced".
- **Picking inside iframes or shadow roots.** Extraction clones only the top
  document (`document.cloneNode(true)`), so a selector inside those could never
  match the clone anyway (see §8).
- **Selection-mode capture.** It stays unaffected, as in P2-1.

## 3. User flow

```
Popup (on the article)                    Page (picker overlay, popup closed)
┌──────────────────────────────┐
│ …generated Markdown…         │
│ Something unwanted in the    │
│ result? Remove parts of this │──click──► injects picker, popup closes
│ page →                       │
└──────────────────────────────┘
                                          1. HOVER: a blue box follows the mouse,
                                             with a chip "Sidebar · Related articles…"
                                          2. CLICK: the box locks. Every element the
                                             rule would remove is tinted red.
                                          3. PANEL (bottom of the page):
                                             ┌────────────────────────────────────────┐
                                             │ Remove this sidebar from future        │
                                             │ conversions of www.example.com?        │
                                             │ ( ) Just this one                      │
                                             │ (•) All 4 similar items (highlighted)  │
                                             │ [Bigger] [Smaller]                     │
                                             │ [Confirm]  [Pick again]  [Cancel]      │
                                             │ ▸ Advanced: aside.related-posts        │
                                             └────────────────────────────────────────┘
                                          4. CONFIRM → "Saved. Open Page to Markdown
                                             again to see the cleaner result."
                                             [Undo] [Pick another] [Done]
```

Entry points (popup only, never on restricted pages):

1. **Contextual link** under the Markdown tabs in the `ready` state: *"Something
   unwanted in the result? Remove parts of this page →"*. This is the main
   entry. It shows up exactly when the user is looking at the junk.
2. **Settings card link**, next to "Manage per-site overrides →": *"Pick
   elements to remove →"*.

### Keyboard

| Key | Action |
|---|---|
| `Esc` | Cancel picking and remove the overlay (from any state, wherever focus is) |
| `↑` / `↓` | Bigger (parent) / Smaller (back down the clicked path) when an element is locked, with focus on the page or on a panel button (a pick moves focus to Confirm). Never scrolls the page. On a focused scope radio, the arrows switch the radio as usual |
| `Enter` | Confirm, when an element is locked, with focus on the page or on Confirm. On any other panel control, Enter activates that control as usual |

While the picker is active, no other key reaches the page (§8).

The panel's buttons are real `<button>`s in tab order. Status changes are
announced through an `aria-live="polite"` region. Picking an element with the
keyboard alone is a known v1 limit: there is no keyboard way to hover an
arbitrary element. Once an element is locked, everything else works from the
keyboard.

### Copy (plain language, no jargon in the default view)

| State | Text |
|---|---|
| Hovering | "Click the part of the page you don't want in your Markdown. Esc to cancel." |
| Locked, chosen rule matches 1 | "Remove this **{friendly name}** from future conversions of **{hostname}**?" |
| Locked, chosen rule matches N > 1 | "Remove these **{N} similar {kind}s** (highlighted) from future conversions of **{hostname}**?" The count is always stated, whether or not the radio is shown |
| Both scopes exist | radio: "Just this one" / "All {N} similar items (highlighted)". The sentence follows the chosen scope |
| No stable rule | "Can't make a reliable rule for this exact part. Try **Bigger**." (Confirm disabled) |
| Already built-in | "This is already removed automatically. No rule needed." (Confirm disabled) |
| Already a rule | "You already have a rule that removes this." (Confirm disabled) |
| Too much | "This would remove most of the page. Try **Smaller**." (Confirm disabled) |
| Whole page | "That's the whole page. Pick something inside it." |
| Saved | "Saved. Open Page to Markdown again to see the cleaner result." |
| Quota | "Your site rules are full. Remove some in Settings → Per-site overrides." |
| Write failed | "Couldn't save the rule. Please try again." (stay in Locked state) |

Friendly names come from tag/role:
`nav`→navigation menu, `aside`→sidebar, `header`→header, `footer`→footer,
`form`→form, `img`/`picture`→image, `figure`→figure, `video`→video,
`iframe`→embedded frame, `table`→table, `ul`/`ol`→list, `button`→button,
`a`→link, `h1–h6`→heading, `p`→paragraph, `[role=dialog]`→pop-up,
anything else→box. The text after the `·` is the first 40 characters of the
element's `textContent` with whitespace collapsed, or nothing if it is empty.

## 4. Architecture

No new permissions. `activeTab` already grants the popup's tab, and the
picker runs in the same isolated world as `content/extract.js`. That is why no
`content_scripts` entry and no host permission are needed.
`src/tests/manifest.test.ts` must pass unchanged, and that proves it.

```
popup ──executeScript({files:['content/picker.js']})──► page (isolated world)
      ──executeScript({func: () => window.__pageToMarkdownPicker?.start()})
      ──window.close()
                                              picker.ts
                                              ├─ shadow-root host (overlay + panel)
                                              ├─ capture-phase listeners
                                              ├─ selector.ts  (pure: candidates)
                                              └─ addSiteSelector() ──► chrome.storage.sync
options page ◄── chrome.storage.onChanged ────────────────────────────┘
```

Why the picker writes storage itself: the popup is gone by the time the user
clicks (it closes on focus loss). The background worker is minimal by design,
holding no state and only relaying context-menu clicks, so we don't route
through it. Content scripts can use `chrome.storage.sync` directly. The write
reuses the same pure validation and quota code the options page uses, so both
paths follow the same rules.

### Files

| File | Change |
|---|---|
| `src/picker/selector.ts` | **new.** Pure DOM logic: candidate selectors, stability rules, safety check, friendly name. No chrome APIs. |
| `src/content/picker.ts` | **new.** Overlay, panel, event handling, state machine, `window.__pageToMarkdownPicker`. |
| `src/content/noise.ts` | **new.** `NOISE_SELECTORS` moved out of `extract.ts`, so the picker can say "already removed automatically" without running `extract.ts`'s side effect. `extract.ts` imports it. |
| `src/content/safety.ts` | **new.** `MAX_REMOVED_TEXT_SHARE = 0.5`, `removedTextShare()`, and `prepareRuleCheck()`, the one size check that `extract.ts` and the picker both call (§5a). |
| `src/content/extract.ts` | skips any site selector that fails the safety check, and returns them as `skippedSiteSelectors` (§5a). |
| `src/types/index.ts` | `ExtractionSuccess.skippedSiteSelectors: string[]` (always `[]` for selection capture). |
| `src/options/site-overrides-logic.ts` | add pure `withSelectorAdded()` / `withSelectorRemoved()`. |
| `src/utils/site-overrides.ts` | add `addSiteSelector()` / `removeSiteSelector()` (read → pure merge → write). |
| `src/popup/Popup.tsx` | two entry links, plus the "N removal rules on this site · Manage" line (see §7). |
| `src/popup/hooks/useExtraction.ts` | add `startPicker(tabId)` next to `runInjection` (same two-step pattern). |
| `src/options/OptionsApp.tsx` | live reload on storage change, unsaved-edit guard, helper text (see §6). |
| `vite.content.config.ts` | build either entry by `--mode` (IIFE cannot hold two inputs, see §9). |
| `package.json` | build script: one more `vite build --config vite.content.config.ts --mode picker`. |
| `README.md` | feature bullet, a Permissions note ("activeTab covers the picker"), the shortcut. |

## 5. Selector generation (`src/picker/selector.ts`)

### What a good selector means here

The rule runs on *future* visits to *other pages* of the same site, against a
clone of the live DOM, before Readability. So it must be:

1. **Stable**: it must survive a reload and a different article. That means no
   hashed CSS-in-JS classes, no auto ids, and no state classes.
2. **Safe**: it must never remove the article itself.
3. **Readable**: a user who opens the options page should recognise it.

### Token rules

```ts
// Only plain identifiers: no escaping is ever needed, and odd characters
// (`md:flex`, `w-1/2`, React's `:r1:` ids) are generated/utility tokens anyway.
const SAFE_IDENT = /^-?[A-Za-z_][A-Za-z0-9_-]*$/;

const STATE = /^(is|has)-|^(active|open|opened|closed|show|shown|hidden|visible|selected|current|focus|focused|hover|expanded|collapsed|loaded|loading|sticky|fixed|scrolled)$/;
const GENERIC = /^(container|wrapper|wrap|inner|outer|content|row|col|clearfix|flex|grid|block|box|main|section|item)$/;

export function isStableToken(token: string): boolean {
  if (!SAFE_IDENT.test(token) || token.length > 40) return false;
  if (/^(css|sc|jsx|svelte|astro|emotion)-/.test(token)) return false;     // CSS-in-JS
  if (/__[A-Za-z0-9]{5,}$/.test(token)) return false;                      // CSS modules hash
  if (/\d{4,}/.test(token)) return false;                                  // ad-12345678, ember1234
  // any -/_ segment of 5+ chars mixing letters and digits: "3fGh2", "a1b2c"
  return !token.split(/[-_]/).some((s) => s.length >= 5 && /\d/.test(s) && /[a-z]/i.test(s));
}
export const isStableClass = (c: string) => isStableToken(c) && !STATE.test(c) && !GENERIC.test(c);
```

Attributes that sites keep stable on purpose: `data-testid`, `data-test`,
`data-qa`, `data-component`, `data-module`, `itemprop`, plus `role`, and
`aria-label` when it is 40 characters or fewer. The value must pass
`SAFE_IDENT`, or match `/^[\w .,'-]{1,40}$/` for `aria-label`, so it can be
quoted as `[attr="value"]` without escaping.

### Candidates, in preference order

For the locked element `el` (tag `t`):

1. `#id`: id is stable and `document.querySelectorAll('#id').length === 1`.
2. `t.c`: for each stable class `c`.
3. `t.c1.c2`: pairs of stable classes, only if no single class qualified.
4. `t[attr="v"]`: stable attributes from the list above.

If none of 1–4 qualifies, there is no candidate. The panel shows the "No
stable rule" state and suggests **Bigger**. Its parent usually carries a stable
class or id.

> **Decision: no structural `nth-of-type` fallback in v1.**
> The first draft had a 5th candidate: an `#anchor > div:nth-of-type(3) > …`
> chain, labelled *fragile*. The options were:
>
> - **A. Keep it, labelled fragile.** Every element is pickable. But a position
>   chain is exactly the rule a redesign breaks, and when it breaks it doesn't
>   just stop matching. It can **shift onto different content**:
>   `div:nth-of-type(3)` becomes the article's second section. The §5a guard
>   only catches removals over 50% of the page, so a quietly wrong smaller
>   removal gets through. The users this feature is for can't judge a
>   "fragile" warning either.
> - **B. Drop it and rely on Bigger.** Some elements can't be picked as
>   themselves, and the user widens the pick instead. Every saved rule is
>   built from names the site chose (id, class, test attribute), so it either
>   keeps matching the same thing or stops matching.
>
> **Recommendation: B.** A rule that can silently remove the wrong content is
> worse than a step the user can see ("Try Bigger"), and B is also less code
> and fewer tests. Revisit only if QA shows "No stable rule" on a large share
> of real picks. Count it during manual QA (§11).

Each candidate is kept only if all of these hold:

- `querySelectorAll` does not throw, and the result contains `el`.
- `isValidSelector()` from `site-overrides-logic.ts` accepts it. This is the
  same check as a typed rule, so the picker can never save something the
  options page would reject.
- **Safety:** `prepareRuleCheck(document).removesTooMuch(selector)` is false
  (§5a). This is **the same function extraction calls**, so the picker accepts
  a rule if and only if extraction would apply it. It measures against the
  page **after the built-in pre-clean**, not against `document.body` (see §5a
  for why). It also keeps `html` and `body` out, since they count as the whole
  page. If it fails, the candidate is dropped. If every candidate fails but
  `buildCandidates(el, doc, { ignoreSize: true })` still finds one, the panel
  shows "Too much"; otherwise it shows "No stable rule".

### Output

```ts
export interface PickResult {
  exact: Candidate | null;   // first kept candidate with matchCount === 1
  similar: Candidate | null; // first kept class/attr candidate (2–4) with matchCount > 1, all matches same tag
}
export interface Candidate { selector: string; matchCount: number }
export function buildCandidates(el: Element, doc: Document, opts?: { ignoreSize?: boolean }): PickResult;
export function friendlyName(el: Element): string;
export function coveredBy(el: Element, selectors: string[]): string | null; // first selector matching el or an ancestor
```

Panel default: `similar` when it exists (most junk repeats: ad slots, "related"
cards). Otherwise `exact`. The radio only shows when both exist and differ.

`isBuiltInNoise(el)` (`content/safety.ts`) gives the "already removed
automatically" state. It is the same rule the extraction noise pass applies,
so the two agree by construction: callout asides (`<aside class="warning">`)
are exempt from the bare `aside` rule, because extraction keeps them for the
converter. Any other built-in rule (a `cookie-banner` class, an enclosing
`<nav>`) still removes them. `coveredBy(el, existingRulesForHost)` gives the
"already a rule" state. Both check ancestors too, because removing a parent
removes the child.

## 5a. Extraction-time safety check (`extract.ts`)

The picker's check (§5) runs once, on the page where the rule was made. A
rule keeps running on every later visit, and sites change. After a redesign,
`.related-posts` can end up on the element that wraps the article, and the
export comes out empty. Typed rules have the same risk today. So extraction
re-checks every site selector, every time:

```ts
// src/content/safety.ts
export const MAX_REMOVED_TEXT_SHARE = 0.5;

/** Share of the body text inside the selector's OUTERMOST matches (nested matches count once). */
export function removedTextShare(doc: Document, selector: string, baseline?: number): number;

/** THE size check, shared by extraction and the picker. */
export function prepareRuleCheck(doc: Document): {
  copy: Document; // the page after the built-in pre-clean
  removesTooMuch(selector: string): boolean;
};
```

**What it measures against: the page after the built-in noise pass**, not
`document.body`. `prepareRuleCheck` clones the page and removes
`NOISE_SELECTORS` from the clone, except that callout asides are exempt from
the bare `aside` rule (see `isBuiltInNoise`, §5). That clone is exactly what
site rules run against. Callout asides keep their `<aside>` tag until after
the site rules, so a rule picked for one (`aside.warning`) matches it. Only
then does extraction rewrite them to `<section>`s for Readability, which
would otherwise delete every `<aside>`. The baseline is that clone's body
text, measured once with whitespace collapsed.

*Why:* site rules never see the navigation, sidebars and footers the
built-in pass has already removed, so a share measured against the raw
`document.body` is the wrong question. A real-browser probe on MDN showed the
cost. Menus, sidebar and footer hold about half the page text, so the
article body measured 47% of `document.body` (the picker accepted it) but 97%
of the cleaned page (extraction skipped it every time). The picker offered a
rule that could never run. One function measured one way removes that class
of disagreement by construction.

**With no text left to measure** (empty, image-only, or all-noise pages, so
the baseline is 0), any rule that matches something counts as too much. 0/0
proves nothing is safe, and treating it as 0% would let a rule covering the
whole page through. A rule that matches nothing is never too much. An invalid
selector matches nothing.

In `extractPage`:

1. `const { copy, removesTooMuch } = prepareRuleCheck(document)`. `copy` is
   what Readability parses.
2. For each site selector, in order: if `removesTooMuch(selector)`, **skip it**
   (remove nothing) and push it onto `skippedSiteSelectors`. Otherwise remove
   its matches from `copy` as today. An invalid selector keeps today's
   behaviour (caught and ignored), and it is not reported as skipped. Each
   rule is checked against the copy as earlier rules left it, but always
   against the original baseline.
3. Return `skippedSiteSelectors` on `ExtractionSuccess`.

The check is per rule. Several rules that are each under 50% can together
remove more. That is out of scope for v1, because a combined budget would
need an order of blame that no user could follow.

Reporting: the popup's rule-count line (§7) gains a skipped part, *"2 removal
rules active on this site · 1 skipped because it would have removed most of
the page · Manage"*. Batch export ignores the field. A skipped rule there just
means the tab exports with more content, which is the safe direction.

This check ships before the picker (§13 step 2). It protects typed rules too.

## 6. Storage write & the options page

### Pure merge (in `site-overrides-logic.ts`, unit-tested)

```ts
export type AddSelectorResult =
  | { ok: true; overrides: SiteOverrides }
  | { ok: false; reason: 'duplicate' | 'invalid' | 'quota' };

export function withSelectorAdded(o: SiteOverrides, host: string, sel: string, quota: number): AddSelectorResult {
  if (!isBareHostname(host) || !isValidSelector(sel)) return { ok: false, reason: 'invalid' };
  const current = o[host] ?? [];
  if (current.includes(sel)) return { ok: false, reason: 'duplicate' };
  const next = { ...o, [host]: [...current, sel] };
  return exceedsQuota(next, quota) ? { ok: false, reason: 'quota' } : { ok: true, overrides: next };
}
export function withSelectorRemoved(o: SiteOverrides, host: string, sel: string): SiteOverrides; // drops the key when the list empties
```

`host` is `location.hostname`. It is already lowercase and bare, and it is
exactly what `siteSelectorsForUrl` matches against (`new URL(tab.url).hostname`).
That removes the www mismatch for every picked rule.

`addSiteSelector(host, sel)` in `utils/site-overrides.ts` does
`getSiteOverrides()` → `withSelectorAdded(…, chrome.storage.sync.QUOTA_BYTES_PER_ITEM)`
→ `setSiteOverrides()`. Undo calls `removeSiteSelector`.

### Options page must stop overwriting newer data (prerequisite)

Today `OptionsApp` reads overrides once on mount. If an options tab is open
while the user picks, its next **Save** writes its stale cards over the picked
rule. The same already happens with two options tabs. So, before the picker
ships:

- Track `dirty` (set on any card edit/add/remove; cleared on load and on
  successful save).
- `chrome.storage.onChanged` (area `sync`, key `SITE_OVERRIDES_STORAGE_KEY`):
  - not dirty → `setCards(overridesToCards(newValue ?? {}))` silently. The
    picked rule just appears in the hostname's textarea, which is the
    "relevant input field" the user sees update.
  - dirty → show a banner: *"Your site rules were changed somewhere else (for
    example by the page picker). [Load latest] Your unsaved edits here will be
    lost."* Save stays allowed. Saving is an explicit choice to keep this tab's
    version.
- `beforeunload` prompt while dirty. This also fixes the existing "close the
  tab and lose your edits" problem.
- On load **failure**, keep `loaded` false and show an error instead of
  enabling Save on an empty list. Today a failed read followed by Save writes
  `{}` and deletes every stored rule.

Helper text under the section intro: *"Don't know CSS? Open Page to Markdown
on the site and choose **Remove parts of this page**. It fills this in for
you."*

## 7. Popup changes

- `startPicker(tabId)` in `useExtraction.ts`:
  ```ts
  await chrome.scripting.executeScript({ target: { tabId }, files: ['content/picker.js'] });
  await chrome.scripting.executeScript({ target: { tabId }, func: () => window.__pageToMarkdownPicker?.start() });
  ```
  On success the popup calls `window.close()` so the page is in view. On
  failure: `toast.error('Could not access page')`, the same as extraction.
- Entry links as in §3. Hide both when `restricted` is true.
- **Rule-count line** under the toolbar in `ready` state, when the site has
  rules: *"2 removal rules active on this site · Manage"*. When extraction
  skipped any (§5a), the line adds *"· 1 skipped because it would have removed
  most of the page"* in the warning colour. The active count is
  `siteSelectorsForUrl(...).length − skippedSiteSelectors.length`.
  `generate()` already calls `siteSelectorsForUrl`, so keep both numbers in
  state. This answers "did my rule do anything?", which today has no answer
  anywhere in the UI. Selection capture shows no line, because rules don't
  apply to it.

## 8. Picker runtime (`src/content/picker.ts`)

### Isolation from the page

- One host `<div data-page-to-markdown-picker>` appended to
  `document.documentElement`, `position: fixed; inset: 0; z-index: 2147483647;
  pointer-events: none`, with a **closed** shadow root. All overlay/panel
  markup lives inside it, so page CSS can't leak in and ours can't leak out.
- **Styling. Primary: a constructable stylesheet.**
  `const sheet = new CSSStyleSheet(); sheet.replaceSync(PICKER_CSS); shadow.adoptedStyleSheets = [sheet];`
  This is CSSOM rather than a `<style>` element, so a page's `style-src` CSP
  is not expected to govern it. **Fallback: inline `element.style`.** After
  adopting, check `getComputedStyle(panel).position === 'fixed'`. If that
  check fails, or the `CSSStyleSheet` constructor or `adoptedStyleSheets`
  throws, apply the same rules as `Object.assign(el.style, …)` objects. CSP
  does not block those, because setting style properties through the CSSOM is
  not a `style` attribute in the markup. Both paths read one rules object, so
  they can't drift apart. No `<style>` element in either path.
- **Required QA (blocks release): verify on github.com**, whose CSP is strict.
  The panel and highlight boxes must render styled on a GitHub page, and the
  fallback must render styled when the primary path is forced off with a test
  flag. Record which path ran in the QA notes.
- The highlight boxes (hover box, red tints for matches) are absolutely
  positioned divs with `pointer-events: none`, placed from
  `getBoundingClientRect()`. They are re-placed on `scroll` (capture, so inner
  scrollers count) and `resize`, throttled with `requestAnimationFrame`. Cap
  the red tints at 50 boxes. The count in the copy is still the real one.
- The panel has `pointer-events: auto`.

### Events

Listeners go on `window` in the **capture** phase for `pointermove`,
`pointerdown`, `pointerup`, `mousedown`, `mouseup`, `click`, `auxclick`,
`dblclick`, `contextmenu`, `mousemove`, `keydown`, `keypress` and `keyup`.
An event is *in the panel* when `event.composedPath()` contains our host.

- **Pointer events:** in the panel, let them through. Otherwise call
  `preventDefault()`, `stopPropagation()` and `stopImmediatePropagation()`.
  A blocked `click` becomes a pick **only if `event.isTrusted`**. A page
  script's synthetic click is blocked like any other but never picked:
  GitHub's `/` shortcut, for example, clicks its own search button.
  (`start()` takes an `isTrusted` test seam, because jsdom can't create
  trusted events.)
- **Keys, wherever focus is** (on the page or in the panel): the top-level
  window capture listener is the picker's **only** key handler. It stops
  *every* key from reaching the page (`stopPropagation()` +
  `stopImmediatePropagation()` on `keydown`, `keypress` and `keyup`), so no
  site shortcut fires. No key listener lives inside the shadow root. Panel
  controls work only through browser default behaviour (button activation,
  Tab, the scope radios' arrow keys), which stopping propagation doesn't
  cancel, plus this listener.
- **Defaults cancelled** (`preventDefault()` on `keydown`) **only** for the
  keys the picker handles, so browser shortcuts (Ctrl+T, Ctrl+W, Ctrl+F, F5
  and so on) still work:
  - `Esc` cancels, from anywhere.
  - `↑`/`↓` are Bigger/Smaller (when an element is locked) and never scroll
    the page, unless focus is on a scope radio, where they keep the radio
    group's own behaviour.
  - `Enter` is Confirm (when an element is locked) with focus on the page or
    on Confirm; its default is cancelled there so Confirm runs once. On any
    other panel control, `Enter` activates that control natively.
- The listener can't see which panel control has focus through
  `composedPath()` (the shadow root is closed), so it reads the root's
  `activeElement`. A pick locked by a click moves focus to Confirm.
- **What this blocks, and what it can't.** Our listeners join the window
  capture phase late, because they are added when picking starts. They stop
  every listener on `document` and on elements, and every window-capture
  listener added *after* ours. They **cannot stop page listeners added
  earlier on `window` in the capture phase**: those still see pointer events
  and keys first. Some routers and analytics scripts register exactly there.
  `preventDefault()` still stops the browser's own link navigation, but an
  early listener that navigates through script, or reacts to a key, still
  runs. So "links
  don't navigate and page handlers don't fire" is a **QA check, not a
  guarantee** (§11). If QA finds a site where it matters, the documented
  workaround is to Cancel, and the follow-up is to look at `pointerdown`
  timing. There is no planned fix for v1.
- Hover target = `event.target`. If it is inside a shadow root, use
  `composedPath()` to climb to the outermost host in the light DOM. If it is
  an `<iframe>`, the iframe element itself is the target, because its contents
  can't be picked (non-goal).

### State machine

```
hovering ──click──► locked{path, index, choice} ──confirm──► saving ──ok──► saved{host, selector}
   ▲  ▲               │  ▲  ↑/↓ moves index along path         │                │
   │  └──pick again───┘  └─────────────── error (stay, show message) ┘          │
   │                                                                             │
   └──────────────────────────── pick another ───────────────────────────────────┘
any state ──Esc / Cancel / Done / pagehide──► teardown
```

`path` is the chain from the clicked element up to (not including) `body`.
**Bigger** moves `index` up this chain and **Smaller** moves it back down. The
user can never move past the element they clicked.

`teardown()` removes every listener and the host, and clears
`window.__pageToMarkdownPicker` state. It is idempotent. `start()` while
already active does nothing, so a double click on the popup link or a
re-injection doesn't create a second overlay.

### Undo

`saved` keeps `{host, selector}`. **Undo** calls `removeSiteSelector` and then
returns to `locked` on the same element.

## 9. Build

Rollup's IIFE format cannot code-split, so `extract.js` and `picker.js` can't
share one build. Make `vite.content.config.ts` a function of mode:

```ts
export default defineConfig(({ mode }) => {
  const entry = mode === 'picker' ? 'picker' : 'extract';
  return { /* same as today */ build: { emptyOutDir: false, outDir: 'dist',
    rollupOptions: { input: resolve(__dirname, `src/content/${entry}.ts`),
      output: { format: 'iife', entryFileNames: `content/${entry}.js` } } } };
});
```

`build` script: `… && vite build --config vite.content.config.ts && vite build --config vite.content.config.ts --mode picker`.
This uses `--mode` rather than an env var, so it works the same in PowerShell
and bash.

## 10. Edge cases

| Case | Behaviour |
|---|---|
| Restricted page (`chrome://`, Web Store) | Entry links hidden, same as Generate |
| `file://` without "Allow access to file URLs" | Injection fails → "Could not access page" toast |
| Click on a link/button while picking | Captured and swallowed: default navigation and later listeners are stopped. Page listeners added earlier on window in the capture phase still run (§8). This is a QA check. |
| Element inside an iframe | The iframe element is picked as a whole |
| Element inside a shadow root (web component) | The outermost light-DOM host is picked |
| SVG element | Use `classList` / `getAttribute('class')`, never `.className` (an `SVGAnimatedString`) |
| `html` / `body` | "That's the whole page" |
| Page modal in the top layer (`<dialog>.showModal()`, fullscreen) | Our z-index can't sit above the top layer. Known v1 limit, see §12. |
| Element already removed by `NOISE_SELECTORS` / an existing rule | Informational state, Confirm disabled |
| SPA route change during picking | Picker stays. Re-highlight on the next pointermove. |
| Full navigation / tab close | The page dies, and so does the picker. Nothing is written unless already confirmed. |
| Storage write rejected (quota, sync throttling) | Error copy, stay `locked`, no partial write |
| Options page open while picking | Updates live, or shows the banner (§6) |
| Same selector picked twice | "You already have a rule that removes this" |
| Page with strict CSP (e.g. github.com) | Constructable stylesheet first, then the `element.style` fallback (§8). Required QA on github.com. |
| Site redesign moves a rule's class onto the article wrapper | Extraction skips the rule (§5a), and the popup reports "1 skipped". |

## 11. Test plan

Vitest + jsdom, following the existing `src/tests/*.test.ts(x)` layout:

- **`picker-selector.test.ts`** (pure, highest value):
  - unique stable id → `#id`; React `:r1:`, `ember1234` and duplicate ids are
    rejected
  - `css-1x2y3z`, `sc-bdVaJa`, `Header_nav__3fGh2`, `is-active` and `flex`
    are rejected as classes
  - `aside.related-posts` repeated 4× → `similar` with count 4, plus an
    `exact` that matches 1
  - `data-testid` is used when there are no stable classes
  - no stable id/class/attribute on the element → empty result (no
    structural fallback); its parent with a stable class → a candidate
  - no emitted selector ever contains `:nth-of-type` or `:nth-child`
  - a candidate matching the main article (> 50% of text) is dropped, and if
    everything is dropped the result is empty
  - every emitted selector passes `isValidSelector`
  - `coveredBy` catches an ancestor match
  - `friendlyName` maps `aside` → "Sidebar · Related…"
- **`content-safety.test.ts`** (pure): `removedTextShare` counts nested
  matches once; returns 0 for no match and for an invalid selector (no throw);
  is about 1 for `body > *` on a one-child body; collapses whitespace.
- **`extraction-pipeline.test.ts`** (extend, §5a):
  - a site selector matching the `<article>` wrapper (> 50% of text) is
    skipped: the article text survives in `html`, and the selector is listed
    in `skippedSiteSelectors`
  - a small site selector in the same run (a sidebar) is still applied and
    not listed
  - an invalid site selector is ignored and not listed
  - built-in `NOISE_SELECTORS` are never subject to the check
  - selection capture returns `skippedSiteSelectors: []`
- **Popup rule-count line** (render test, chrome stubbed): 2 rules with 1
  skipped renders "1 removal rule active … · 1 skipped …"; no rules renders no
  line; selection capture renders no line.
- **`site-overrides-logic.test.ts`** (extend): `withSelectorAdded` covers
  new host, append, duplicate, invalid host, invalid selector and quota;
  `withSelectorRemoved` drops an empty host key.
- **`picker.test.ts`** (jsdom controller): `start()` mounts one host, and a
  second `start()` still gives one; a click on a page `<a>` while picking does
  not fire click handlers on the element or on `document`, and its default
  action is prevented (a window-capture listener added *before* `start()` is
  expected to still run, and the test pins that as documented behaviour);
  styles come from `adoptedStyleSheets`, and when `CSSStyleSheet` is stubbed
  to throw, the panel gets inline `style` values instead; Esc tears down, leaving no host and
  restoring page clicks; confirm calls a mocked `chrome.storage.sync.set` with
  the merged map; Undo restores it.
- **`options-app.test.tsx`** (extend): a storage change while clean replaces
  the cards; while dirty it shows the banner and keeps the edits; a load
  failure keeps Save disabled.
- **`manifest.test.ts`**: unchanged, and it must pass. That proves no new
  permission.

Manual QA (load unpacked) on: a news article with a "related" sidebar, a React
site with hashed classes, a page with an embedded iframe, a sticky header, an
RTL page, 150% zoom, and a very long page while scrolling. Plus these
specific checks:

- **Required, blocks release: github.com CSP.** The panel and highlights render
  styled through the primary path, and through the forced fallback (§8).
- **Event blocking:** on GitHub (keyboard shortcuts), a single-page-app site
  with a client-side router, and a page whose links use JS click handlers.
  Record whether any link navigated or any page shortcut fired while picking.
  A hit is a known limit (§8), not a release blocker. Note the site.
- **Safety check:** add a typed rule `article` (or the site's article
  wrapper class) on a news site, convert, and confirm the content survives
  and the popup reports "1 skipped".
- **"No stable rule" rate:** over at least 20 real picks across the sites
  above, count how often "No stable rule" appears before Bigger. This is the
  evidence for revisiting the decision note in §5.

## 12. Risks & open questions

1. **Heuristics will be wrong sometimes, and a stale rule does not always fail
   safe.** A "stable" class can still change in a site redesign. Often the
   rule then matches nothing and removes nothing. But the class can also move
   onto a bigger element, up to the one that wraps the article, and then
   the rule removes most of the export. Mitigations: the extraction-time
   check skips any rule that would remove more than half the page's text, and
   says so in the popup (§5a). Dropping the position-based fallback avoids
   rules that shift onto different content (§5 decision note). The options
   page is there for edits. What remains is a stale rule that wrongly removes
   a smaller part. The rule-count line makes that visible, but nothing catches
   it automatically.
2. **Top layer:** if a site's `<dialog>` covers the panel, a follow-up can
   render the panel with `popover="manual"` + `showPopover()` (Chrome 114+),
   which joins the top layer.
3. **Sync write limits:** each confirm is one write, far under the per-minute
   `chrome.storage.sync` cap, unlike the frontmatter textarea (see review).
4. **Open question:** should picking also be offered from the options page
   (per hostname card, "Pick on an open tab")? It needs the optional
   `<all_urls>` grant that batch export already declares. Deferred until asked.

## 13. Implementation order

Each step leaves the build green and is one reviewable commit.

1. **Options page safety** (§6 prerequisite, review finding #5): dirty
   tracking, `storage.onChanged`, banner, `beforeunload`, plus tests. (The
   load-failure guard has already shipped as review finding #6.) This ships
   value on its own.
2. **Extraction-time safety check** (§5a): `src/content/safety.ts`, the
   `extract.ts` skip, `skippedSiteSelectors`, and the popup rule-count line
   with its skipped part, plus tests. This ships value on its own, because it
   protects typed rules.
3. **Pure merge**: `withSelectorAdded` / `withSelectorRemoved` +
   `addSiteSelector` / `removeSiteSelector`, plus tests.
4. **`src/content/noise.ts`**: move `NOISE_SELECTORS`, `extract.ts` imports
   it. No behaviour change; existing extraction tests stay green.
5. **`src/picker/selector.ts`** + `picker-selector.test.ts`.
6. **`src/content/picker.ts`** + `picker.test.ts` (styling primary +
   fallback, event-blocking scope).
7. **Build wiring** (§9) and check that `dist/content/picker.js` exists after
   `npm run build`.
8. **Popup**: `startPicker` and the two links, plus tests. (The rule-count
   line has already landed in step 2.)
9. **Options helper text, README**, then manual QA (§11). The github.com CSP
   item is required.

Rough size: selector ~120 lines (no structural fallback), picker runtime ~260
(with the style fallback), safety check ~40, everything else ~100.
