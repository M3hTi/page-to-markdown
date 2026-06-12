import { useCallback, useEffect, useState } from 'react';
import type { ExtractionResult, ExtractionSuccess } from '@/types';
import { isRestrictedUrl } from '@/utils/restricted';

/** Extracted text below this length triggers one delayed retry (dynamic pages). */
const THIN_CONTENT_CHARS = 200;
const RETRY_DELAY_MS = 1000;

export type ExtractionOutcome =
  | { status: 'ok'; payload: ExtractionSuccess; thin: boolean }
  | { status: 'no-content' }
  | { status: 'injection-failed' };

async function runInjection(tabId: number): Promise<ExtractionResult | null> {
  // Pass 1: inject the bundled extractor (Readability + pre-clean) which
  // exposes window.__pageToMarkdownExtract in the isolated world.
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content/extract.js'],
  });
  // Pass 2: call it via func injection, which serializes the return value.
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => window.__pageToMarkdownExtract?.() ?? null,
  });
  return (result?.result as ExtractionResult | null) ?? null;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function extractFromTab(tabId: number): Promise<ExtractionOutcome> {
  let result: ExtractionResult | null;
  try {
    result = await runInjection(tabId);
  } catch (err) {
    console.error('Injection failed', err);
    return { status: 'injection-failed' };
  }

  if (result?.ok && result.textLength < THIN_CONTENT_CHARS) {
    // Likely a dynamic page that hadn't finished rendering; retry once.
    await sleep(RETRY_DELAY_MS);
    try {
      const retry = await runInjection(tabId);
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

  const extract = useCallback(async (): Promise<ExtractionOutcome> => {
    if (tabId === undefined) return { status: 'injection-failed' };
    setLoading(true);
    try {
      return await extractFromTab(tabId);
    } finally {
      setLoading(false);
    }
  }, [tabId]);

  return { extract, loading };
}
