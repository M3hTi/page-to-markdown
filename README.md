# Page to Markdown

A Chrome extension (Manifest V3) that converts the active webpage into clean, readable Markdown — **entirely locally**. The only outbound request it can ever make is the optional, off-by-default image download described under [Privacy](#privacy).

## Features

- **One-click conversion** — extracts the primary readable content with Mozilla Readability and converts it to GFM Markdown with Turndown.
- **Context-menu capture** — right-click a text selection → **Convert selection to Markdown** opens the popup pre-populated with just that selection (Chrome 127+; on older Chrome the icon shows an `MD` badge — click it to finish, the pending capture stays valid for 60 s).
- **Keyboard shortcut** — `Ctrl+Shift+Y` (`Cmd+Shift+Y` on macOS) opens the popup. Rebindable at `chrome://extensions/shortcuts`.
- **Noise stripping** — navs, sidebars, footers, cookie banners, newsletter forms, and ad containers are removed before parsing.
- **Code blocks with language detection** — explicit class hints (`language-js`, `lang-python`, `hljs-typescript`) are used first; otherwise highlight.js auto-detects across a restricted 19-language subset, falling back to an untagged fence on low confidence.
- **Markdown / Preview tabs** — raw Markdown in a read-only textarea, plus a rendered preview (react-markdown + remark-gfm + rehype-highlight). The preview never loads images: each one shows as a placeholder with its alt text and a "not loaded in preview" note. The Markdown keeps the real image links.
- **Copy & Download** — copy to clipboard or download as a `.md` file named from the slugified page title (e.g. `understanding-javascript-closures.md`).
- **Eight toggles** (persisted via `chrome.storage.sync`, all on by default except **Download Images** and **Obsidian Preset**):
  - **Include Metadata** — YAML frontmatter, rendered from the frontmatter template (title, source URL, and export date by default).
  - **Include Table of Contents** — nested, GitHub-anchor-linked outline of the headings.
  - **Preserve Images** — `![alt](absolute-url)` with lazy-load (`data-src`/`srcset`) fallback; off drops images.
  - **Preserve Links** — links with relative URLs resolved to absolute; off unwraps to plain text.
  - **Detect Code Language** — off emits untagged fences.
  - **Download Images** — default **off**. On download, saves every image referenced in the output beside the `.md` and rewrites the links to relative paths. See [Privacy](#privacy).
  - **Auto-generate on Open** — the popup converts the page immediately on open (the toolbar's **Regenerate** re-runs it); off restores the v1 click-to-generate flow. A pending context-menu selection capture always takes precedence.
  - **Obsidian Preset** — default **off**. Pins Include Metadata, Preserve Images and Download Images on, for the `<slug>/<slug>.md` + `<slug>/assets/` layout a vault can swallow whole. Pinned switches show their forced value and stop responding; your stored choices are untouched, so switching the preset off restores them. Callouts already emit as GitHub alerts, which Obsidian renders natively, and filenames are wikilink-safe for every export, so there is nothing else to flip. No vault detection, no `obsidian://` URIs.
- **Right-to-left pages** — Persian, Arabic, Hebrew and other right-to-left content is laid out right-to-left in Typora, Obsidian, VS Code and GitHub. Extraction reports the direction of what it captured: for a whole page, the direction of the content Readability picked (its nearest `dir` attribute), falling back to `<html dir>`; for a selection, the computed direction where the selection sits, so an RTL quote on an English page is RTL and vice versa. RTL output is wrapped like this, with frontmatter first and outside the wrapper:

  ```markdown
  ---
  title: "…"
  ---

  <div dir="rtl">

  ## Table of Contents
  …
  # Title
  …body…

  </div>
  ```

  The blank lines inside the `<div>` keep the Markdown in between rendered as Markdown. The setting is **Right-to-left wrapper** on the options page (right-click the icon → Options), on by default; turn it off to get plain Markdown with no wrapper. Left-to-right pages are never changed, byte for byte. Copy, Download, batch export and the Obsidian preset all produce the same wrapped output, and the popup's Preview shows RTL content right-to-left. Table-of-contents anchors follow GitHub's format for non-Latin headings too: Persian combining marks such as the ezafe `ٔ` are kept, and zero-width non-joiners (ZWNJ) are dropped from anchors while staying in the text.
- **Frontmatter template** — the options page carries an editable YAML block, saved automatically half a second after you stop typing, and at once when you leave the box or close the tab. A failed save is shown under the box. Substitutes `{{title}}`, `{{url}}`, `{{date}}`, and `{{byline}}` (plain string replacement, no template engine); values are escaped for double-quoted YAML scalars. Must be `---`-fenced — an invalid template is ignored, the export falls back to the default block, and the popup says so once.
- **Per-site extraction overrides** — an options page (right-click the icon → Options, or the "Manage per-site overrides →" link in the popup) where you map a hostname to extra CSS selectors removed before Readability runs, on top of the built-in noise stripping. Exact hostname match only; validated and quota-guarded at save time. As a safety net, a rule whose matches would remove more than half of a page's text is skipped for that conversion rather than emptying the export. After converting, the popup shows how many of the site's rules ran and how many were skipped ("2 removal rules active on this site · 1 skipped…"). If the rules change in another tab while the page is open, it reloads them. If you have unsaved edits, it keeps them and shows a banner offering to load the latest instead, and closing the tab with unsaved edits asks first.
- **Batch export** — a dedicated page (popup → "Export open tabs →") listing the http(s) tabs in the current window with checkboxes. Tabs convert one at a time, each reporting its own status, and a tab that fails or has no readable content is skipped rather than aborting the batch. Output is either one `.md` per tab or a single file whose sections are split by a rule (frontmatter omitted there — YAML only means anything at the top of a file). Images are never downloaded in a batch, whatever the per-page toggle says.
  - **Permissions:** listing tabs uses the install-time `tabs` permission. Scripting a *non-active* tab additionally needs a host grant, so `<all_urls>` is declared as an **optional** host permission and requested the first time you run a batch export. Decline it and batch export stays disabled — the single-tab converter runs on `activeTab` and never touches this grant.
- **GFM tables** — with a plain-text fallback for tables using `rowspan`/`colspan` or nesting, which GFM cannot express.
- **Callout detection** — note/tip/important/warning/caution boxes (detected from classes/roles like `note`, `info`, `warn`, `danger`, `callout`, `admonition`, including BEM-style names) become GitHub alerts (`> [!WARNING]`), which GitHub, GitLab, and Obsidian render with icons and colored borders; other renderers degrade gracefully to plain blockquotes. The preview pane renders them with matching icons and borders. Mapping: `note`/`info`/`notice` → `[!NOTE]`, `tip`/`hint` → `[!TIP]`, `important` → `[!IMPORTANT]`, `warning`/`warn`/`attention` → `[!WARNING]`, `caution`/`danger`/`error` → `[!CAUTION]`; generic `callout`/`admonition`/`alert` containers default to `[!NOTE]`.

## Tech Stack

TypeScript (strict) · React 18 · Vite + @crxjs/vite-plugin · Tailwind CSS · shadcn/ui-style components · lucide-react · Sonner · @mozilla/readability · turndown + turndown-plugin-gfm · react-markdown + remark-gfm + rehype-highlight · highlight.js · Vitest

## Development Setup

```bash
npm install
npm run dev        # Vite dev server with CRXJS HMR (popup only)
npm test           # Vitest unit tests
npm run typecheck  # tsc --noEmit
```

## Build

```bash
npm run build
```

This runs three steps:

1. `tsc --noEmit` — strict type check.
2. `vite build` — CRXJS builds the popup, manifest, and assets into `dist/`.
3. `vite build --config vite.content.config.ts` — a second pass bundles `src/content/extract.ts` (which embeds Readability) into `dist/content/extract.js` as a self-contained IIFE. Injected scripts can't use ES module imports, so this file must be bundled separately; CRXJS only manages entries declared in the manifest, and this extension deliberately declares no `content_scripts` (see Architecture).

Placeholder icons can be regenerated with `node scripts/generate-icons.mjs`.

> **CRXJS note:** `@crxjs/vite-plugin@2.6.1` (stable) installed and built cleanly with Vite 5, so the manual multi-entry fallback described in the spec was not needed — except for the on-demand content script, which is intentionally outside CRXJS's scope as described above.

## Load into Chrome

1. Run `npm run build`.
2. Open `chrome://extensions`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `dist/` folder.
5. Pin the extension and click its icon on any article page, then press **Generate Markdown**.

> **Keyboard shortcut on a reloaded dev install:** Chrome only auto-assigns a command's `suggested_key` the *first time* it sees that command for a given extension install — it cannot be set programmatically after that, and reloading an unpacked extension with a changed suggested key does not retry the assignment. If `chrome://extensions/shortcuts` shows a blank entry for Page to Markdown, that's this one-time dev-loop artifact, not a bug. Two ways to fix it: **remove the extension and Load unpacked again** (a genuinely fresh install auto-binds the current suggested key immediately, confirmed by testing), or assign it yourself once at `chrome://extensions/shortcuts` without reinstalling. Either way it persists across every future rebuild.

## Permissions

| Permission | Why |
|---|---|
| `activeTab` | Grants temporary access to the tab you invoke the extension on — no host permissions needed. |
| `scripting` | Injects the extraction script on demand with `chrome.scripting.executeScript`. |
| `downloads` | Saves the generated `.md` file via `chrome.downloads.download` — and, with **Download Images** on, each referenced image too. Chrome performs those requests, which is why the feature needs no host permission and never meets a CORS wall. |
| `storage` | Persists your settings with `chrome.storage.sync`: the toggles, the frontmatter template, and the per-site override map (plus a short-lived in-session pending-capture flag in `chrome.storage.session`). Nothing else is stored, and nothing leaves your browser. |
| `contextMenus` | Registers the single "Convert selection to Markdown" right-click item. Grants no page access. |
| `tabs` | Lists the URL and title of your open tabs so the batch export page can show them. It grants no access to their _contents_. |
| _(no permission)_ | The `options_ui` manifest entry adds a settings page for per-site overrides. Options pages require no permission of their own. |

There are **no required host permissions**. Batch export declares `<all_urls>` as an _optional_ host permission, because `activeTab` only ever covers the tab you invoked the extension on and a background tab cannot be scripted without one. It is requested the first time you run a batch export, never at install; decline it and batch export stays disabled while every single-tab flow carries on unaffected.

A background service worker exists solely because context-menu registration requires one — it registers the menu item and relays clicks to the popup; it holds no state and does nothing else.

## Architecture

```
popup (React)                         page (isolated world)
┌────────────────────────────┐        ┌───────────────────────────────┐
│ Generate Markdown          │ 1. inject files: content/extract.js    │
│  ├─ chrome.scripting ──────┼──────► │ clone document, pre-clean,    │
│  │                         │        │ Readability.parse()           │
│  ├─ chrome.scripting ──────┼──────► │ window.__pageToMarkdownExtract│
│  │   (func call)           │ ◄──────┼── serializable payload        │
│  ▼                         │        └───────────────────────────────┘
│ Turndown + GFM + custom    │
│ rules → frontmatter → TOC  │
│  ├─ Copy  (navigator.clipboard, execCommand fallback)
│  └─ Download (Blob URL + chrome.downloads, created in popup —
│      MV3 service workers have no URL.createObjectURL)
└────────────────────────────┘
```

Key MV3 decisions:

- **No `content_scripts` in the manifest.** The extractor is injected on demand (`activeTab` + `scripting`), keeping host permissions at zero.
- **Readability runs in the page context** against a `document.cloneNode(true)` copy, because Readability mutates the DOM it parses and needs a live DOM (it is never run in the popup or a worker).
- **The injected script returns only serializable data** (title, byline, URL, article HTML, text length). All Turndown conversion, TOC building, metadata, and language detection happen in the popup, where the npm bundle lives.
- **Two-step injection:** the bundled file exposes a function on `window` (isolated world), and a second `executeScript({ func })` call invokes it — `func` injection serializes return values cleanly, which file injection does not guarantee.
- **Context-menu handshake:** the worker flags a pending selection capture in `chrome.storage.session` and calls `chrome.action.openPopup()` (falling back to an `MD` badge on the icon where that API is unavailable). The popup consumes the flag on open — if fresh (< 60 s) it runs the exact same selection pipeline as the "Convert selection" button. Conversion never happens in the worker.
- **Thin-content retry:** if extraction yields < 200 characters, it retries once after 1 s (dynamic pages), then shows the thin result with a warning.

## Error Handling

| Condition | Behavior |
|---|---|
| Restricted page (`chrome://`, `about:`, Web Store, …) | Inline "This page can't be converted" message; no injection attempted |
| Injection fails | Toast: "Could not access page" |
| No readable content | Inline message with a suggestion to try another page |
| Thin result (< 200 chars) | One retry after 1 s, then a visible warning |
| Clipboard failure | `execCommand('copy')` fallback, then an error toast suggesting manual copy |
| Download failure | Error toast including the reason from `chrome.runtime.lastError` |
| An image fails to download | Per-image degradation: the `.md` is saved regardless, and the toast reads "3 of 12 images could not be saved" |
| Conversion throws | Toast: "Markdown generation failed" + console log |

## Privacy

Extraction, conversion, and preview all run locally in your browser. Page content is sent nowhere, and the only things stored are your toggle preferences, your frontmatter template, and your per-site overrides (all in `chrome.storage.sync`).

The preview does not load images, so opening it contacts no server. Images appear as alt-text placeholders. As a backstop, the extension pages carry a content security policy of `img-src 'self' data: blob:`, so even a stray remote `<img>` would be blocked rather than fetched.

**The one network carve-out.** With **Download Images** on (default: off), pressing **Download** makes Chrome request each image URL that already appears in the converted output, so the files can be saved into `assets/`. Specifically:

- It happens **only** on an explicit Download press — never on page load, popup open, or conversion.
- The requests go **only** to image URLs already present on the page you converted. No other host is contacted, nothing is uploaded, and no analytics or telemetry exist anywhere in this extension.
- Chrome issues the requests through its own downloads stack, so no host permission is involved.
- Turn the toggle off and the extension makes no network requests at all.

The download layout with the toggle on:

```
Downloads/
  understanding-closures/
    understanding-closures.md      ![Hero](assets/01-hero.jpg)
    assets/
      01-hero.jpg
```

The whole folder can be moved into an Obsidian vault as a unit and the images still resolve.

## Limitations

- With **Download Images** on, the `.md` is written *after* the images settle, because Chrome corrects an image's extension to match its actual bytes and the links have to match. Closing the popup mid-save therefore loses the `.md`, though the images still land. Images still in flight after 15 s keep the requested name, which is the one case where a link can go stale.
- A third-party download manager (IDM, FDM, and similar) that registers `chrome.downloads.onDeterminingFilename` overrides the filename this extension asks for, which flattens the export into your downloads root under the server's own names (and can give the `.md` a random ID for a name). The extension detects images saved outside `<slug>/assets/`. It links them to their web URLs instead of a missing folder, and the download toast says another extension changed where downloads go. Disable that extension to use **Download Images**.
- Readability targets article-like pages; web apps, dashboards, and image-heavy pages may yield little or no content.
- Text direction comes from `dir` attributes on the whole-page path: a page that sets right-to-left only through CSS (`direction: rtl`, no `dir` attribute) is treated as left-to-right there. Selections use the browser's computed direction.
- Tables with `rowspan`/`colspan` or nested tables are downgraded to plain-text lines (GFM cannot express them).
- Language auto-detection is heuristic; ambiguous snippets are left untagged by design (relevance < 5).
- The popup bundle is ~600 kB minified (highlight.js + react-markdown dominate); fine for an extension popup but flagged by Vite's chunk-size warning.
- shadcn's Tooltip was skipped in favor of native `title` hints on the settings labels (avoids an extra Radix dependency for marginal value).
- `npm run dev` HMR covers the popup only; changes to `src/content/extract.ts` require a rebuild.

## Future Enhancements

- Optional image downloading alongside the `.md` file.
- Batch export of all open tabs.
