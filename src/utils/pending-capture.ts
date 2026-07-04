/**
 * Context-menu → popup handshake (#19). The background worker flags a pending
 * selection capture in chrome.storage.session; the popup consumes the flag on
 * open (read + delete) and, when fresh, runs the existing selection pipeline.
 * Session storage because the flag must not outlive the browser session, and
 * its default access level already restricts it to trusted extension contexts.
 */

const PENDING_SELECTION_KEY = 'pending-selection-capture';

/**
 * A flag that was never consumed (popup blocked, user walked away) must not
 * hijack an unrelated popup open later, so it expires. 60 s comfortably covers
 * the badge-fallback path (user clicks the icon manually) without letting a
 * forgotten flag surprise the next open.
 */
export const PENDING_SELECTION_TTL_MS = 60_000;

/** Pure freshness gate: flagged within the TTL, and never "from the future". */
export function isPendingFresh(flaggedAt: number, now: number): boolean {
  const age = now - flaggedAt;
  return age >= 0 && age <= PENDING_SELECTION_TTL_MS;
}

export async function flagPendingSelectionCapture(now = Date.now()): Promise<void> {
  await chrome.storage.session.set({ [PENDING_SELECTION_KEY]: now });
}

/** Read-and-delete: a pending flag triggers at most one capture. */
export async function consumePendingSelectionCapture(now = Date.now()): Promise<boolean> {
  const stored = await chrome.storage.session.get(PENDING_SELECTION_KEY);
  const flaggedAt = stored[PENDING_SELECTION_KEY] as unknown;
  if (typeof flaggedAt !== 'number') return false;
  await chrome.storage.session.remove(PENDING_SELECTION_KEY);
  return isPendingFresh(flaggedAt, now);
}
