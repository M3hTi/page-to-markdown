import { describe, expect, it } from 'vitest';
import { resolveOpenAction } from '@/popup/open-action';

// Pure resolver for what the popup does on open. P1-1 (#19): a fresh pending
// selection capture (from the context menu) → run the selection pipeline.
// P1-3 (#21): otherwise, the auto-generate toggle → whole-page generation.
// Restricted pages always idle — the restricted UI is unchanged from v1.

describe('resolveOpenAction — popup on-open dispatch (#19, #21)', () => {
  it('runs the selection pipeline when a pending context-menu capture is waiting', () => {
    expect(
      resolveOpenAction({ pendingSelection: true, autoGenerate: false, restricted: false }),
    ).toBe('capture-selection');
  });

  it('auto-generates the whole page when the toggle is on and nothing is pending (#21)', () => {
    expect(
      resolveOpenAction({ pendingSelection: false, autoGenerate: true, restricted: false }),
    ).toBe('generate');
  });

  it('a pending selection capture wins over auto-generate (#21 precedence)', () => {
    expect(
      resolveOpenAction({ pendingSelection: true, autoGenerate: true, restricted: false }),
    ).toBe('capture-selection');
  });

  it('REGRESSION GUARD: toggle off with nothing pending is the v1 idle popup', () => {
    expect(
      resolveOpenAction({ pendingSelection: false, autoGenerate: false, restricted: false }),
    ).toBe('idle');
  });

  it('stays idle on a restricted page regardless of pending capture or toggle', () => {
    expect(
      resolveOpenAction({ pendingSelection: true, autoGenerate: true, restricted: true }),
    ).toBe('idle');
  });
});
