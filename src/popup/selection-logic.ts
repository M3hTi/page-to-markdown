import type { ExtractionResult, ExtractionSuccess } from '@/types';

// Pure decision logic for selection capture (#12). No React, no DOM rendering —
// just the choices the popup makes, so the Phase-2 UI only has to render them.

// Leading YAML frontmatter block as emitted by buildFrontmatter: `---\n…\n---`.
function stripFrontmatter(markdown: string): string {
  const match = markdown.match(/^---\n[\s\S]*?\n---\n?/);
  return match ? markdown.slice(match[0].length) : markdown;
}

/**
 * Empty-output gate. A converted result is "usable" when it has a non-whitespace
 * Markdown BODY (frontmatter excluded), and "empty" otherwise (→ no-content
 * message). Keys on the produced Markdown, NOT on text length, so an image-only
 * result (`![](src)`, zero text) is still usable while a frontmatter-only or
 * whitespace-only result is empty.
 */
export function hasUsableBody(markdown: string): boolean {
  return stripFrontmatter(markdown).trim().length > 0;
}

/** Which capture affordance the popup should present for a selection state. */
export type Affordance = 'offer-both' | 'whole-page-only';

/**
 * Maps the popup's selection state to its affordance: a present selection →
 * offer both "Convert selection" and "Convert whole page"; absent → whole-page
 * only (the UI adds the "select text first" hint).
 */
export function selectionAffordance(selectionPresent: boolean): Affordance {
  return selectionPresent ? 'offer-both' : 'whole-page-only';
}

/** Resolution of an authoritative selection-capture attempt. */
export type CaptureResolution =
  | { action: 'convert'; payload: ExtractionSuccess }
  | { action: 'no-selection' };

/**
 * Resolves what to do with the result of an authoritative selection capture
 * (read fresh at action time). A captured selection → convert it; no selection
 * at capture time → the no-selection / reselect signal, NEVER a silent fallback
 * to whole-page capture.
 */
export function resolveSelectionCapture(result: ExtractionResult): CaptureResolution {
  return result.ok ? { action: 'convert', payload: result } : { action: 'no-selection' };
}

/** Outcome of a full selection-capture attempt, for the popup to render. */
export type SelectionOutcome =
  | { kind: 'ready'; markdown: string; payload: ExtractionSuccess }
  | { kind: 'empty' } // a selection was captured but produced no usable Markdown
  | { kind: 'no-selection' }; // nothing was selected at capture time

/**
 * Orchestrates one authoritative selection capture end to end: resolve the
 * capture, convert the payload (the caller injects the conversion so this stays
 * pure), then apply the empty-output gate. The popup only dispatches to this and
 * renders the result. `convert` is never called for an absent selection, so
 * there is no silent whole-page fallback.
 */
export function runSelectionCapture(
  captureResult: ExtractionResult,
  convert: (payload: ExtractionSuccess) => string,
): SelectionOutcome {
  const resolution = resolveSelectionCapture(captureResult);
  if (resolution.action === 'no-selection') return { kind: 'no-selection' };
  const markdown = convert(resolution.payload);
  return hasUsableBody(markdown)
    ? { kind: 'ready', markdown, payload: resolution.payload }
    : { kind: 'empty' };
}
