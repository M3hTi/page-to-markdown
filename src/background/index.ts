import { MENU_ID, resolveContextMenuClick } from '@/background/menu';
import { flagPendingSelectionCapture } from '@/utils/pending-capture';

// Minimal background service worker (#19). It exists ONLY because context-menu
// registration requires one (v2 ground rule: no background worker without a
// concrete need). No persistent state, no other responsibilities — extraction
// and conversion stay in the popup, per the architecture invariants.

chrome.runtime.onInstalled.addListener(() => {
  // removeAll first: onInstalled also fires on extension update, and creating
  // a duplicate id would surface as a runtime error.
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: 'Convert selection to Markdown',
      contexts: ['selection'],
    });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const action = resolveContextMenuClick(info.menuItemId, tab?.id);
  if (action.kind !== 'capture') return;

  void (async () => {
    // Flag first so the popup — however it ends up opening — finds it.
    await flagPendingSelectionCapture();
    try {
      // Chrome 127+; the menu click is a user gesture, so this is permitted.
      await chrome.action.openPopup();
    } catch {
      // Older Chrome or the popup could not open programmatically: badge the
      // tab as a prompt. A manual icon click opens the popup, which consumes
      // the same pending flag (it stays fresh for PENDING_SELECTION_TTL_MS).
      try {
        await chrome.action.setBadgeText({ tabId: action.tabId, text: 'MD' });
      } catch {
        // Tab already gone — nothing to badge.
      }
    }
  })();
});
