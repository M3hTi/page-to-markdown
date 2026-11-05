import { useCallback, useEffect, useState } from 'react';
import type { CaptureMode, ExtractionResult, ExtractionSuccess } from '@/types';
import { isRestrictedUrl } from '@/utils/restricted';

/** Extracted text below this length triggers one delayed retry (dynamic pages). */
const THIN_CONTENT_CHARS = 200;
const RETRY_DELAY_MS = 1000;

export type ExtractionOutcome =
  | { status: 'ok'; payload: ExtractionSuccess; thin: boolean }
  | { status: 'no-content' }
  | { status: 'injection-failed' };

async function runInjection(
  tabId: number,
  mode: CaptureMode = 'whole-page',
  siteSelectors: string[] = [],
): Promise<ExtractionResult | null> {
  // Pass 1: inject the bundled extractor (Readability + pre-clean) which
  // exposes window.__pageToMarkdownExtract in the isolated world.
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content/extract.js'],
  });
  // Pass 2: call it via func injection, which serializes the return value.
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (m: CaptureMode, s: string[]) => window.__pageToMarkdownExtract?.(m, s) ?? null,
    args: [mode, siteSelectors],
  });
  return (result?.result as ExtractionResult | null) ?? null;
}

/**
 * Lightweight probe of whether the active tab currently has a non-empty text
 * selection — drives the popup's affordance on open. Failures (restricted page
 * etc.) read as "no selection".
 */
export async function probeSelectionPresent(tabId: number): Promise<boolean> {
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => (window.getSelection()?.toString().trim().length ?? 0) > 0,
    });
    return res?.result === true;
  } catch {
    return false;
  }
}

/**
 * Authoritative selection capture: re-reads and serializes the selection at
 * click time (#10's selection mode). Returns no-content when the selection is
 * gone by capture time; throws only on injection failure.
 */
export async function captureSelectionFromTab(tabId: number): Promise<ExtractionResult> {
  const result = await runInjection(tabId, 'selection');
  return result?.ok ? result : { ok: false, reason: 'no-content' };
}

/**
 * Injects the element picker into the tab and starts it (picker spec §7):
 * the same two-step pattern as runInjection. Throws when the page can't be
 * scripted, so the caller can say so and keep the popup open.
 */
export async function startPicker(tabId: number): Promise<void> {
  await chrome.scripting.executeScript({ target: { tabId }, files: ['content/picker.js'] });
  await chrome.scripting.executeScript({
    target: { tabId },
    func: () => window.__pageToMarkdownPicker?.start(),
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function extractFromTab(
  tabId: number,
  siteSelectors: string[] = [],
): Promise<ExtractionOutcome> {
  let result: ExtractionResult | null;
  try {
    result = await runInjection(tabId, 'whole-page', siteSelectors);
  } catch (err) {
    console.error('Injection failed', err);
    return { status: 'injection-failed' };
  }

  if (result?.ok && result.textLength < THIN_CONTENT_CHARS) {
    // Likely a dynamic page that hadn't finished rendering; retry once.
    await sleep(RETRY_DELAY_MS);
    try {
      const retry = await runInjection(tabId, 'whole-page', siteSelectors);
      if (retry?.ok && retry.textLength > result.textLength) result = retry;
    } catch (err) {
      console.error('Retry injection failed', err);
    }
  }

  if (!result || !result.ok) return { status: 'no-content' };
  return { status: 'ok', payload: result, thin: result.textLength < THIN_CONTENT_CHARS };
}

/** Resolves the active tab and whether it can be scripted at all. */
export function useActiveTab() {
  const [tab, setTab] = useState<chrome.tabs.Tab | null>(null);
  const [restricted, setRestricted] = useState(false);

  useEffect(() => {
    chrome.tabs
      .query({ active: true, currentWindow: true })
      .then(([active]) => {
        setTab(active ?? null);
        setRestricted(isRestrictedUrl(active?.url));
      })
      .catch(() => setRestricted(true));
  }, []);

  return { tab, restricted };
}

export function useExtraction(tabId: number | undefined) {
  const [loading, setLoading] = useState(false);

  const extract = useCallback(
    async (siteSelectors: string[] = []): Promise<ExtractionOutcome> => {
      if (tabId === undefined) return { status: 'injection-failed' };
      setLoading(true);
      try {
        return await extractFromTab(tabId, siteSelectors);
      } finally {
        setLoading(false);
      }
    },
    [tabId],
  );

  const captureSelection = useCallback(async (): Promise<ExtractionResult> => {
    if (tabId === undefined) throw new Error('No active tab');
    setLoading(true);
    try {
      return await captureSelectionFromTab(tabId);
    } finally {
      setLoading(false);
    }
  }, [tabId]);

  return { extract, captureSelection, loading };
}
