// Pure decision for what the popup does when it opens (#19, #21). Follows the
// selection-logic.ts pattern: the popup only dispatches on the result.

export type OpenAction = 'capture-selection' | 'generate' | 'idle';

export interface OpenContext {
  /** A fresh pending context-menu capture was consumed for this open. */
  pendingSelection: boolean;
  /** The "Auto-generate on Open" toggle (#21). */
  autoGenerate: boolean;
  /** The active tab cannot be scripted (chrome://, Web Store, …). */
  restricted: boolean;
}

/**
 * Restricted pages always resolve to idle — the v1 restricted UI is untouched.
 * A pending context-menu capture (the user's explicit gesture) wins over the
 * ambient auto-generate toggle; with the toggle off the popup opens idle,
 * exactly as in v1.
 */
export function resolveOpenAction(ctx: OpenContext): OpenAction {
  if (ctx.restricted) return 'idle';
  if (ctx.pendingSelection) return 'capture-selection';
  return ctx.autoGenerate ? 'generate' : 'idle';
}
