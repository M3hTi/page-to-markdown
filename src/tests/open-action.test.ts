import { describe, expect, it } from 'vitest';
import { resolveOpenAction } from '@/popup/open-action';

// Pure resolver for what the popup does on open (#19). P1-1 scope: a fresh
// pending selection capture (from the context menu) → run the selection
// pipeline; otherwise idle. Restricted pages always idle — the restricted UI
// is unchanged from v1.

describe('resolveOpenAction — popup on-open dispatch (#19)', () => {
  it('runs the selection pipeline when a pending context-menu capture is waiting', () => {
    expect(resolveOpenAction({ pendingSelection: true, restricted: false })).toBe(
      'capture-selection',
    );
  });

  it('stays idle with no pending capture', () => {
    expect(resolveOpenAction({ pendingSelection: false, restricted: false })).toBe('idle');
  });

  it('stays idle on a restricted page even with a pending capture', () => {
    expect(resolveOpenAction({ pendingSelection: true, restricted: true })).toBe('idle');
  });
});
