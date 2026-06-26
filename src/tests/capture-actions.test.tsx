import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CaptureActions } from '@/popup/components/CaptureActions';

// Render React components in jsdom with the already-installed react-dom (no RTL).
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

function render(ui: ReactElement): void {
  act(() => {
    root.render(ui);
  });
}
const buttons = () => Array.from(container.querySelectorAll('button'));
const noop = () => {};

describe('CaptureActions — affordance rendering (#12)', () => {
  it('REGRESSION GUARD: whole-page-only renders exactly the existing "Generate Markdown" action', () => {
    render(
      <CaptureActions
        affordance="whole-page-only"
        loading={false}
        disabled={false}
        onConvertSelection={noop}
        onWholePage={noop}
      />,
    );
    expect(buttons()).toHaveLength(1);
    expect(container.textContent).toContain('Generate Markdown');
    expect(container.textContent).not.toContain('Convert selection');
    expect(container.textContent).not.toContain('Convert whole page');
  });

  it('offer-both renders "Convert selection" and "Convert whole page", not the single Generate button', () => {
    render(
      <CaptureActions
        affordance="offer-both"
        loading={false}
        disabled={false}
        onConvertSelection={noop}
        onWholePage={noop}
      />,
    );
    expect(buttons()).toHaveLength(2);
    expect(container.textContent).toContain('Convert selection');
    expect(container.textContent).toContain('Convert whole page');
    expect(container.textContent).not.toContain('Generate Markdown');
  });

  it('dispatches the matching handler on click', () => {
    const onConvertSelection = vi.fn();
    const onWholePage = vi.fn();
    render(
      <CaptureActions
        affordance="offer-both"
        loading={false}
        disabled={false}
        onConvertSelection={onConvertSelection}
        onWholePage={onWholePage}
      />,
    );
    const [selectionBtn, wholePageBtn] = buttons();
    act(() => {
      selectionBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onConvertSelection).toHaveBeenCalledOnce();
    expect(onWholePage).not.toHaveBeenCalled();
    act(() => {
      wholePageBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onWholePage).toHaveBeenCalledOnce();
  });
});
