/**
 * Copies text from the popup. The async clipboard API works because the
 * popup document is focused; if it throws, fall back to a hidden textarea
 * with execCommand('copy'). Throws when both paths fail.
 */
export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    // Fall through to the legacy path.
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } finally {
    textarea.remove();
  }
  if (!ok) {
    throw new Error('Clipboard copy failed');
  }
}
