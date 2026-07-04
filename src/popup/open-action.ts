// Pure decision for what the popup does when it opens (#19). Follows the
// selection-logic.ts pattern: the popup only dispatches on the result.

export type OpenAction = 'capture-selection' | 'idle';

export interface OpenContext {
  /** A fresh pending context-menu capture was consumed for this open. */
  pendingSelection: boolean;
  /** The active tab cannot be scripted (chrome://, Web Store, …). */
  restricted: boolean;
}

/**
 * Restricted pages always resolve to idle — the v1 restricted UI is untouched.
 * Otherwise a pending context-menu capture runs the selection pipeline.
 */
export function resolveOpenAction(ctx: OpenContext): OpenAction {
  if (ctx.restricted) return 'idle';
  return ctx.pendingSelection ? 'capture-selection' : 'idle';
}
