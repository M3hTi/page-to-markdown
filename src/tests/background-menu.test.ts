import { describe, expect, it } from 'vitest';
import { MENU_ID, resolveContextMenuClick } from '@/background/menu';

// Pure decision logic for the background worker's context-menu click (#19).
// The worker itself is thin wiring (register menu, dispatch) and stays
// untested, like Popup.tsx — decisions live here.

describe('resolveContextMenuClick — worker click dispatch (#19)', () => {
  it('resolves our menu item on a real tab to a capture action with that tab id', () => {
    expect(resolveContextMenuClick(MENU_ID, 42)).toEqual({ kind: 'capture', tabId: 42 });
  });

  it('ignores clicks from other menu items', () => {
    expect(resolveContextMenuClick('some-other-menu', 42)).toEqual({ kind: 'ignore' });
  });

  it('ignores clicks with no tab id (e.g. from a context with no tab)', () => {
    expect(resolveContextMenuClick(MENU_ID, undefined)).toEqual({ kind: 'ignore' });
  });
});
