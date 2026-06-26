import { describe, expect, it, vi } from 'vitest';
import {
  hasUsableBody,
  selectionAffordance,
  resolveSelectionCapture,
  runSelectionCapture,
} from '@/popup/selection-logic';
import type { ExtractionSuccess } from '@/types';

// 1. Empty-output gate — keys on produced Markdown BODY (excluding frontmatter),
//    not text length.
describe('hasUsableBody — empty-output gate (#12)', () => {
  it('treats a normal Markdown body as usable', () => {
    expect(hasUsableBody('# Title\n\nSome real content here.')).toBe(true);
  });

  it('treats an image-only result as usable (non-empty body, zero text)', () => {
    expect(hasUsableBody('![A cat](https://x.test/cat.png)\n')).toBe(true);
    expect(hasUsableBody('![](https://x.test/cat.png)\n')).toBe(true); // empty-alt image
  });

  it('treats a frontmatter-only result (no body) as empty', () => {
    const md = '---\ntitle: "Page"\nsource: "https://x.test/"\nexported_at: "2026-06-25"\n---\n\n\n';
    expect(hasUsableBody(md)).toBe(false);
  });

  it('treats a whitespace-only result as empty', () => {
    expect(hasUsableBody('   \n  \n')).toBe(false);
  });

  it('treats frontmatter + a real body as usable', () => {
    expect(hasUsableBody('---\ntitle: "Page"\n---\n\nActual body text.')).toBe(true);
  });
});

// 2. Selection state → affordance (pure mapping the UI just renders).
describe('selectionAffordance — selection-state → affordance (#12)', () => {
  it('offers both actions when a selection is present', () => {
    expect(selectionAffordance(true)).toBe('offer-both');
  });

  it('offers whole-page only when there is no selection', () => {
    expect(selectionAffordance(false)).toBe('whole-page-only');
  });
});

// 3. Authoritative-capture resolution (race handling) — never a silent
//    whole-page fallback.
describe('resolveSelectionCapture — capture race handling (#12)', () => {
  const payload: ExtractionSuccess = {
    ok: true,
    title: 'Clip',
    byline: null,
    url: 'https://x.test/',
    html: '<p>hello</p>',
    textLength: 5,
  };

  it('resolves a captured selection to the convert path with its payload', () => {
    expect(resolveSelectionCapture(payload)).toEqual({ action: 'convert', payload });
  });

  it('resolves a gone/absent selection to no-selection (never whole-page fallback)', () => {
    const res = resolveSelectionCapture({ ok: false, reason: 'no-content' });
    expect(res).toEqual({ action: 'no-selection' });
    expect(res.action).not.toBe('convert');
  });
});

// 4. The orchestrator the popup dispatches to: capture → resolve → convert → gate.
describe('runSelectionCapture — capture-to-outcome orchestration (#12)', () => {
  const payload: ExtractionSuccess = {
    ok: true,
    title: 'Clip',
    byline: null,
    url: 'https://x.test/',
    html: '<p>hi</p>',
    textLength: 2,
  };

  it('captured selection converting to a usable body → ready', () => {
    const convert = vi.fn(() => '# Clip\n\nReal body text.');
    expect(runSelectionCapture(payload, convert)).toEqual({
      kind: 'ready',
      markdown: '# Clip\n\nReal body text.',
      payload,
    });
    expect(convert).toHaveBeenCalledWith(payload);
  });

  it('captured selection converting to an empty body → empty (the gate is consulted)', () => {
    const convert = vi.fn(() => '   \n');
    expect(runSelectionCapture(payload, convert)).toEqual({ kind: 'empty' });
  });

  it('no selection at capture → no-selection, and convert is NOT called (no whole-page fallback)', () => {
    const convert = vi.fn(() => 'should never run');
    expect(runSelectionCapture({ ok: false, reason: 'no-content' }, convert)).toEqual({
      kind: 'no-selection',
    });
    expect(convert).not.toHaveBeenCalled();
  });
});
