import { defineManifest } from '@crxjs/vite-plugin';

// "storage" is included (beyond the minimal activeTab/scripting/downloads set)
// solely to persist the five settings toggles via chrome.storage.sync.
export default defineManifest({
  manifest_version: 3,
  name: 'Page to Markdown',
  version: '1.0.0',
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
  permissions: ['activeTab', 'scripting', 'downloads', 'storage'],
});
