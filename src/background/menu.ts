/** The one context-menu item this extension registers. */
export const MENU_ID = 'convert-selection-to-markdown';

export type MenuClickAction = { kind: 'capture'; tabId: number } | { kind: 'ignore' };

/**
 * Pure dispatch for a context-menu click (#19): our menu item on a real tab →
 * capture that tab's selection; anything else (foreign menu id, no tab) is
 * ignored. The worker only wires this to chrome.contextMenus.onClicked.
 */
export function resolveContextMenuClick(
  menuItemId: string | number,
  tabId: number | undefined,
): MenuClickAction {
  if (menuItemId !== MENU_ID || tabId === undefined) return { kind: 'ignore' };
  return { kind: 'capture', tabId };
}
