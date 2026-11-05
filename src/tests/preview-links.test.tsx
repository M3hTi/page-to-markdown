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

describe('Preview links open outside the popup', () => {
  // A same-window link would navigate the popup itself to the external page,
  // throwing away the generated Markdown.
  it('renders every link with target="_blank" and rel="noreferrer"', () => {
    const preview = renderPreview('See [the docs](https://example.com/docs) and [home](https://example.com/).');
    const links = Array.from(preview.querySelectorAll('a'));
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noreferrer');
    }
    expect(links[0].getAttribute('href')).toBe('https://example.com/docs');
  });
});
