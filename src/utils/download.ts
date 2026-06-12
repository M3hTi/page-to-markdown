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
