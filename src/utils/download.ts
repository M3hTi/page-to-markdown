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
 * download regardless of what this popup is still around to see.
 */
export async function downloadImageAssets(
  assets: Array<{ url: string; filename: string }>,
  timeoutMs = 15_000,
): Promise<AssetDownloadResult> {
  if (assets.length === 0) return { saved: 0, failed: 0 };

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
    const ids: number[] = [];
    let rejected = 0;

    for (const asset of assets) {
      try {
        ids.push(await startDownload({ url: asset.url, filename: asset.filename, saveAs: false }));
      } catch (err) {
        // Chrome refused it outright — unsupported scheme, illegal filename.
        console.warn('Image download rejected', asset.url, err);
        rejected++;
      }
    }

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

    return {
      saved: ids.filter((id) => settled.get(id) === true).length,
      failed: rejected + ids.filter((id) => settled.get(id) === false).length,
    };
  } finally {
    chrome.downloads.onChanged.removeListener(listener);
  }
}
