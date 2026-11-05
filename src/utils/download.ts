import { savedWhereRequested, type AssetOutcome, type ImageAsset } from '@/utils/image-assets';

/**
 * Triggers a .md download from the popup. MV3 service workers lack
 * URL.createObjectURL, so the Blob URL is created here in the popup
 * context and revoked once the download has been handed to Chrome.
 */
export async function downloadMarkdown(content: string, filename: string): Promise<void> {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  try {
    await new Promise<number>((resolve, reject) => {
      chrome.downloads.download({ url, filename, saveAs: false }, (downloadId) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(downloadId);
        }
      });
    });
  } finally {
    // Delay revocation so Chrome has read the Blob before the URL dies.
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}

/** Hands one URL to Chrome, resolving with its download id once it has started. */
function startDownload(options: chrome.downloads.DownloadOptions): Promise<number> {
  return new Promise((resolve, reject) => {
    chrome.downloads.download(options, (downloadId) => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else resolve(downloadId);
    });
  });
}

export interface AssetDownloadResult {
  saved: number;
  failed: number;
  /** Of `failed`: saved, but not where asked (a download manager renamed it). */
  misplaced: number;
  /** Where Chrome actually wrote each asset — the Markdown is reconciled against this. */
  outcomes: AssetOutcome[];
}

/** Asks Chrome for the name it settled on, which may differ from the request:
 * the extension is corrected to match the bytes, and collisions get " (1)".
 * Returns the absolute local path as Chrome reports it — applyAssetOutcomes
 * reduces it to a basename, where that is covered by tests. */
function actualFilename(id: number): Promise<string | null> {
  return new Promise((resolve) => {
    chrome.downloads.search({ id }, (items) => resolve(items?.[0]?.filename || null));
  });
}

/**
 * Saves the images of a P2-2 export (the extension's only network activity).
 *
 * Chrome performs each request, so there is no fetch and no CORS to lose to —
 * but that also means a failure only surfaces asynchronously, as an
 * `interrupted` state on downloads.onChanged. The listener is attached before
 * the first download starts so a fast image cannot settle unobserved.
 *
 * ponytail: images still in flight when the timeout expires count as neither
 * saved nor failed — a slow CDN is not a failure, and Chrome finishes the
 * download regardless of what this popup is still around to see. Their links
 * keep the requested name, which is the one case that can still go stale.
 */
export async function downloadImageAssets(
  assets: ImageAsset[],
  timeoutMs = 15_000,
): Promise<AssetDownloadResult> {
  if (assets.length === 0) return { saved: 0, failed: 0, misplaced: 0, outcomes: [] };

  const settled = new Map<number, boolean>();
  let onSettle = () => {};
  const listener = (delta: chrome.downloads.DownloadDelta) => {
    const state = delta.state?.current;
    if (state === 'complete' || state === 'interrupted') {
      settled.set(delta.id, state === 'complete');
      onSettle();
    }
  };
  chrome.downloads.onChanged.addListener(listener);

  try {
    // id === null means Chrome refused it outright (unsupported scheme, illegal
    // filename); the asset order is kept so outcomes line up with the plan.
    const started: Array<{ asset: ImageAsset; id: number | null }> = [];

    for (const asset of assets) {
      try {
        const id = await startDownload({ url: asset.url, filename: asset.filename, saveAs: false });
        started.push({ asset, id });
      } catch (err) {
        console.warn('Image download rejected', asset.url, err);
        started.push({ asset, id: null });
      }
    }
    const ids = started.map((s) => s.id).filter((id): id is number => id !== null);

    await new Promise<void>((resolve) => {
      const allSettled = () => ids.every((id) => settled.has(id));
      if (allSettled()) return resolve();

      const timer = setTimeout(() => {
        onSettle = () => {};
        resolve();
      }, timeoutMs);

      onSettle = () => {
        if (!allSettled()) return;
        clearTimeout(timer);
        onSettle = () => {};
        resolve();
      };
    });

    const outcomes: AssetOutcome[] = await Promise.all(
      started.map(async ({ asset, id }) => ({
        asset,
        savedAs: id !== null && settled.get(id) !== false ? await actualFilename(id) : null,
      })),
    );

    // An image saved outside <slug>/assets/ (another extension rewrote the
    // path) counts as failed: the Markdown links it by URL instead.
    const failed = outcomes.filter((o) => !savedWhereRequested(o)).length;
    return {
      saved: outcomes.length - failed,
      failed,
      misplaced: outcomes.filter((o) => o.savedAs !== null && !savedWhereRequested(o)).length,
      outcomes,
    };
  } finally {
    chrome.downloads.onChanged.removeListener(listener);
  }
}
