import { describe, expect, it } from 'vitest';
import { PENDING_SELECTION_TTL_MS, isPendingFresh } from '@/utils/pending-capture';

// Freshness gate for the context-menu → popup handshake (#19). A pending flag
// that was never consumed (popup blocked, user walked away) must not hijack an
// unrelated popup open minutes later — it expires after the TTL.

describe('isPendingFresh — pending-capture TTL (#19)', () => {
  const flaggedAt = 1_000_000;

  it('is fresh immediately after flagging', () => {
    expect(isPendingFresh(flaggedAt, flaggedAt)).toBe(true);
  });

  it('is fresh right up to the TTL boundary', () => {
    expect(isPendingFresh(flaggedAt, flaggedAt + PENDING_SELECTION_TTL_MS)).toBe(true);
  });

  it('is stale once the TTL has passed', () => {
    expect(isPendingFresh(flaggedAt, flaggedAt + PENDING_SELECTION_TTL_MS + 1)).toBe(false);
  });

  it('is stale when flagged "in the future" (clock skew) rather than trusting it', () => {
    expect(isPendingFresh(flaggedAt, flaggedAt - 1)).toBe(false);
  });
});
