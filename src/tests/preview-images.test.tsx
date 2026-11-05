import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MarkdownTabs } from '@/popup/components/MarkdownTabs';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

/** Renders the tabs and switches to Preview (Radix activates a trigger on mousedown). */
function renderPreview(markdown: string): HTMLElement {
  act(() => root.render(<MarkdownTabs markdown={markdown} />));
  const trigger = Array.from(container.querySelectorAll('[role="tab"]')).find((t) =>
    t.textContent?.includes('Preview'),
  )!;
  act(() => {
    trigger.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  });
  return container.querySelector('.markdown-preview') as HTMLElement;
}

describe('Preview pane never loads remote images (privacy)', () => {
  const markdown = [
    '![Hero shot](https://cdn.example.com/hero.jpg)',
    '',
    '![](http://example.com/decorative.png)',
  ].join('\n');

  it('renders no <img> with an http(s) src', () => {
    const preview = renderPreview(markdown);
    expect(preview).not.toBeNull();
    const remote = Array.from(preview.querySelectorAll('img')).filter((img) =>
      /^https?:/i.test(img.getAttribute('src') ?? ''),
    );
    expect(remote).toHaveLength(0);
  });

  it('shows a placeholder carrying the alt text and a "not loaded in preview" note', () => {
    const preview = renderPreview(markdown);
    expect(preview.textContent).toContain('Hero shot');
    expect(preview.textContent).toContain('not loaded in preview');
  });
});
