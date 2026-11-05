import { defineManifest } from '@crxjs/vite-plugin';

// "storage" is included (beyond the minimal activeTab/scripting/downloads set)
// solely to persist the six settings toggles and the site-overrides map via
// chrome.storage.sync.
// "contextMenus" (#19) registers the single "Convert selection to Markdown"
// right-click item; it grants no page access. The background service worker
// exists ONLY because context-menu registration requires one — it holds no
// state and does nothing else.
// options_ui (P2-1) adds the per-site-overrides settings page. It requires
// no permission of its own.
// "downloads" (P2-2) also carries the optional image download: Chrome fetches
// each referenced image itself, which is why saving them alongside the .md
// needs no host permission and hits no CORS wall. Off by default — it is the
// extension's only outbound network activity.
// "tabs" (P3-1) is install-time and grants only the URL/title of open tabs, so
// the batch page can list them. Scripting a NON-active tab additionally needs a
// host grant, which is optional_host_permissions and requested at runtime on
// the first batch export. Declining it disables batch export only — the
// single-tab flow runs on activeTab and never touches this grant.
export default defineManifest({
  manifest_version: 3,
  name: 'Page to Markdown',
  version: '1.0.1',
  description:
    'Convert the active webpage into clean, readable Markdown — entirely locally, with no network calls.',
  icons: {
    16: 'icons/icon16.png',
    32: 'icons/icon32.png',
    48: 'icons/icon48.png',
    128: 'icons/icon128.png',
  },
  action: {
    default_popup: 'src/popup/index.html',
    default_icon: {
      16: 'icons/icon16.png',
      32: 'icons/icon32.png',
      48: 'icons/icon48.png',
      128: 'icons/icon128.png',
    },
  },
  background: {
    service_worker: 'src/background/index.ts',
    type: 'module',
  },
  options_ui: {
    page: 'src/options/index.html',
    open_in_tab: true,
  },
  // _execute_action (#20) opens the popup with one keystroke; Chrome dispatches
  // it natively, so no code and no permission are involved. Users rebind it at
  // chrome://extensions/shortcuts.
  commands: {
    _execute_action: {
      suggested_key: {
        default: 'Ctrl+Shift+Y',
        mac: 'Command+Shift+Y',
      },
      description: 'Open the Page to Markdown popup',
    },
  },
  // Backstop for the preview's image placeholders: no extension page may load a
  // remote image. script-src/object-src restate MV3's mandatory floor (setting
  // this key replaces the default). No default-src/connect-src on purpose —
  // image download goes through chrome.downloads, which page CSP does not govern.
  content_security_policy: {
    extension_pages: "script-src 'self'; object-src 'self'; img-src 'self' data: blob:",
  },
  permissions: ['activeTab', 'scripting', 'downloads', 'storage', 'contextMenus', 'tabs'],
  optional_host_permissions: ['<all_urls>'],
});
